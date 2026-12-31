/**
 * GitHub Token Refresh Endpoint
 *
 * Silent re-authentication when the GitHub `provider_token` cookie is missing
 * but the Supabase session is still valid. The browser keeps that cookie for
 * 30 days (`GITHUB_TOKEN_COOKIE_MAX_AGE_SECONDS`). The GitHub OAuth app leaves
 * token expiration off, so a missing cookie is a browser lifetime or a
 * deletion, not a GitHub expiry. Supabase refresh tokens do not expire by
 * default; the access JWT lasts one hour, and session time-box and inactivity
 * limits are separate settings that this project does not set.
 *
 * Flow:
 *  1. A Server Action returns `errorCode: 'GITHUB_TOKEN_MISSING'` (see
 *     `src/lib/actions/types.ts`).
 *  2. The client hook in `src/lib/utils/handle-github-token-missing.ts`
 *     redirects the browser to `/api/auth/github/refresh?next=<current path>`.
 *  3. This route checks the Supabase session, then re-initiates GitHub OAuth.
 *  4. After GitHub OAuth, `/auth/callback` exchanges the code, sets a fresh
 *     `provider_token` cookie via `setGitHubTokenCookie`, and redirects to
 *     `<next>`.
 *
 * `/inbox`, `/focus`, `/cockpit` and `/vigil` come here by themselves
 * (`refreshGitHubTokenOfPage`), in place of steps 1 and 2.
 *
 * A user also gets here by the button "Sign in again" (`signInToGitHubAgain`),
 * with a cookie whose token GitHub has revoked.
 *
 * Defenses:
 *  - Open-redirect prevention on `next` (mirrors `/auth/callback`)
 *  - Attempt cap to break infinite redirect loops if OAuth keeps failing.
 *    The `attempt` query is one input. An httpOnly cookie records a visit
 *    the query still calls 1, which is what happens when sessionStorage throws.
 *  - Rate limit by IP (reuses the `signInWithGitHub` bucket)
 *  - Supabase session check: refresh requires existing login
 *
 * @example
 *   // From a client hook
 *   window.location.href =
 *     `/api/auth/github/refresh?next=${encodeURIComponent('/board/123')}`
 */

import * as Sentry from '@sentry/nextjs'
import { NextResponse } from 'next/server'

import { isAgentSession } from '@/lib/auth/is-agent-session'
import { GITHUB_OAUTH_SCOPES } from '@/lib/constants/github'
import { LOGIN_ERROR } from '@/lib/constants/login-errors'
import { createModuleLogger } from '@/lib/logger'
import { checkRateLimit } from '@/lib/rate-limit/check'
import { logSecurityEvent } from '@/lib/security-events'
import { createRouteHandlerClient } from '@/lib/supabase/server'
import { getForwardedClientIp } from '@/lib/utils/get-client-ip'
import {
  nextRefreshAttempt,
  readRefreshAttempt,
  REFRESH_ATTEMPT_COOKIE,
  refreshAttemptCookieHeader,
  refreshAttemptCookieOptions,
  TOKEN_REFRESH_FAILED_ERROR,
} from '@/lib/utils/refresh-attempt-cookie'
import { sanitizeNextPath } from '@/lib/utils/sanitize-next'

const log = createModuleLogger('github-token-refresh')

/**
 * Cap on silent refresh retries before forcing a hard `/login`. One retry
 * covers transient cookie write failures; persistent failures (e.g., revoked
 * OAuth grant) should surface to the user instead of looping.
 */
const MAX_REFRESH_ATTEMPTS = 1

/**
 * Route handler for `GET /api/auth/github/refresh`.
 *
 * Performs the silent re-authentication flow described in the file-level
 * docblock above: enforces an attempt cap, applies per-IP rate limiting,
 * verifies the Supabase session is still alive, then re-initiates GitHub
 * OAuth and 302-redirects the browser to GitHub. On any failure the user
 * lands on `/login?error=<code>` with a stable error code (no raw error
 * messages are reflected into the URL).
 *
 * @param request - Incoming `Request` from Next.js. Read query params
 *   (`next`, `attempt`), the attempt cookie, and the `x-real-ip` /
 *   `x-forwarded-for` headers.
 * @returns A `NextResponse` redirect — either to GitHub's OAuth URL on
 *   success, or to `/login?error=<code>` on failure (`token_refresh_failed`,
 *   `rate_limited`, `oauth_failed`, `unexpected_error`).
 *
 * @example
 *   // Client-side trigger
 *   window.location.href =
 *     `/api/auth/github/refresh?next=${encodeURIComponent('/board/abc')}`
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)

  const next = sanitizeNextPath(searchParams.get('next'), '/boards')

  // The query is the client's count. The cookie is the server's, and it
  // still advances when sessionStorage could not store the client's count.
  const rawAttempt = Number.parseInt(searchParams.get('attempt') ?? '1', 10)
  const queryAttempt =
    Number.isFinite(rawAttempt) && rawAttempt >= 1 ? rawAttempt : 1
  const attempt = nextRefreshAttempt(
    queryAttempt,
    readRefreshAttempt(refreshAttemptCookieHeader(request)),
  )

  if (attempt > MAX_REFRESH_ATTEMPTS) {
    log.warn({ attempt, next }, 'Silent refresh attempt cap exceeded')
    logSecurityEvent('login_failure', {
      error: 'refresh_attempt_cap_exceeded',
    })
    return NextResponse.redirect(
      `${origin}/login?error=${TOKEN_REFRESH_FAILED_ERROR}`,
    )
  }

  // Rate limit by IP. Reuses the `signInWithGitHub` bucket since each refresh
  // triggers a full GitHub OAuth round-trip — same upstream cost as a fresh
  // sign-in. `x-real-ip` is preferred. Without it, getForwardedClientIp uses
  // the last `x-forwarded-for` hop, so a prefix cannot choose the bucket.
  const realIp = request.headers.get('x-real-ip')?.trim()
  const forwarded = getForwardedClientIp(request.headers)
  const clientIp = realIp || forwarded || '127.0.0.1'
  if (!realIp && !forwarded) {
    log.warn('No trusted client IP header found — falling back to 127.0.0.1')
  }
  const rateLimitResult = checkRateLimit('signInWithGitHub', clientIp)
  if (!rateLimitResult.allowed) {
    log.warn(
      { ip: clientIp, error: rateLimitResult.error },
      'Refresh rate limit exceeded',
    )
    return NextResponse.redirect(
      `${origin}/login?error=${LOGIN_ERROR.rateLimited}`,
    )
  }

  const supabase = await createRouteHandlerClient(request)

  try {
    // The Supabase session must still be valid. If the user logged out, the
    // session expired, or cookies were cleared, refresh is meaningless —
    // bounce them to /login with `next` preserved so they end up where they
    // intended after a fresh sign-in. The token of an AI agent is no browser
    // session: `getUser` answers for it too, so the claims are asked as well.
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()
    const { data: claimsData } = await supabase.auth.getClaims()
    const claims = claimsData?.claims
    const isBrowserSession = claims !== undefined && !isAgentSession(claims)

    if (userError || !user || !isBrowserSession) {
      log.info({ next }, 'No Supabase session — redirecting to login')
      logSecurityEvent('login_failure', {
        error: 'no_session',
        path: 'silent_token_refresh',
      })
      return NextResponse.redirect(
        `${origin}/login?next=${encodeURIComponent(next)}`,
      )
    }

    // Re-initiate GitHub OAuth. The PKCE `code_verifier` cookie is set by
    // the Supabase route-handler client via the cookies() adapter, and Next
    // propagates the cookie mutation onto the redirect response automatically.
    // /auth/callback then reads `next` from the query string and lands the
    // user back on the original page once the new token cookie is in place.
    const callbackUrl = `${origin}/auth/callback?next=${encodeURIComponent(next)}`

    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: callbackUrl,
        scopes: GITHUB_OAUTH_SCOPES,
      },
    })

    if (oauthError) {
      log.error({ error: oauthError.message }, 'OAuth refresh failed')
      Sentry.captureException(oauthError, {
        extra: { context: 'GitHub token refresh' },
      })
      logSecurityEvent('login_failure', {
        error: oauthError.message,
        path: 'silent_token_refresh',
      })
      return NextResponse.redirect(
        `${origin}/login?error=${LOGIN_ERROR.oauthFailed}`,
      )
    }

    if (!data.url) {
      log.error('OAuth refresh: no redirect URL returned')
      Sentry.captureMessage(
        'GitHub OAuth refresh: No redirect URL returned',
        'error',
      )
      logSecurityEvent('login_failure', {
        error: 'no_redirect_url',
        path: 'silent_token_refresh',
      })
      return NextResponse.redirect(
        `${origin}/login?error=${LOGIN_ERROR.oauthFailed}`,
      )
    }

    logSecurityEvent('login_success', {
      userId: user.id,
      path: 'silent_token_refresh',
    })
    const response = NextResponse.redirect(data.url)
    // Record the visit on the redirect itself so the next page load can see it.
    response.cookies.set(
      REFRESH_ATTEMPT_COOKIE,
      String(attempt),
      refreshAttemptCookieOptions(),
    )
    return response
  } catch (unexpectedError) {
    log.error({ error: unexpectedError }, 'Unexpected error in token refresh')
    Sentry.captureException(unexpectedError, {
      extra: { context: 'GitHub token refresh' },
    })
    logSecurityEvent('login_failure', {
      error:
        unexpectedError instanceof Error
          ? unexpectedError.message
          : 'unexpected_error',
      path: 'silent_token_refresh',
    })
    return NextResponse.redirect(
      `${origin}/login?error=${LOGIN_ERROR.unexpectedError}`,
    )
  }
}
