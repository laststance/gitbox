/**
 * Unit Tests: /api/auth/github/refresh route handler
 *
 * Verifies the silent re-auth endpoint behaves correctly across all branches:
 *
 *  A. Open-redirect prevention (`next=//evil`, `next=\evil`, scheme-relative)
 *  B. Attempt cap exceeded (`attempt > MAX_REFRESH_ATTEMPTS`)
 *  C. Per-IP rate limit hit (reuses `signInWithGitHub` bucket)
 *  D. No Supabase session — bounce to /login with `next` preserved
 *  E. Happy path — Supabase returns OAuth URL, response is a 302 to GitHub
 *  F. signInWithOAuth error — redirect to /login?error=oauth_failed
 *  G. Missing data.url after signInWithOAuth — same /login?error=oauth_failed
 *  H. Unexpected exception — redirect to /login?error=unexpected_error
 */

import { NextRequest } from 'next/server'
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import { checkRateLimit } from '@/lib/rate-limit/check'
import { logSecurityEvent } from '@/lib/security-events'
import { createRouteHandlerClient } from '@/lib/supabase/server'

vi.mock('@/lib/supabase/server', () => ({
  createRouteHandlerClient: vi.fn(),
}))

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true }),
}))

vi.mock('@/lib/security-events', () => ({
  logSecurityEvent: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({
  createModuleLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}))

const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'
const MOCK_GITHUB_OAUTH_URL =
  'https://github.com/login/oauth/authorize?client_id=test&redirect_uri=...'

/**
 * Build a Supabase auth-client mock that returns a happy-path session and a
 * fresh OAuth URL by default. Pass overrides to simulate failure modes.
 */
function buildSupabaseMock(
  overrides: {
    getUser?: () => Promise<{ data: { user: unknown }; error: unknown }>
    claims?: Record<string, unknown>
    signInWithOAuth?: () => Promise<{ data: unknown; error: unknown }>
  } = {},
) {
  return {
    auth: {
      getUser:
        overrides.getUser ??
        (async () => ({
          data: { user: { id: MOCK_USER_ID } },
          error: null,
        })),
      getClaims: async () => ({
        data: { claims: overrides.claims ?? { sub: MOCK_USER_ID } },
        error: null,
      }),
      signInWithOAuth:
        overrides.signInWithOAuth ??
        (async () => ({
          data: { url: MOCK_GITHUB_OAUTH_URL },
          error: null,
        })),
    },
  }
}

/**
 * Build a Request that mimics what Next.js hands the route handler.
 *
 * @param search - Query string starting with `?`
 * @param ip - Value forwarded into the `x-forwarded-for` header
 */
function buildRequest(search: string, ip: string = '203.0.113.7'): Request {
  return new Request(`http://localhost:3008/api/auth/github/refresh${search}`, {
    headers: { 'x-forwarded-for': ip },
  })
}

describe('GET /api/auth/github/refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(checkRateLimit).mockReturnValue({ allowed: true })
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock() as never,
    )
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  // ─────────────────────────────────────── Branch E: happy path
  test('redirects to GitHub OAuth URL on the happy path', async () => {
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(MOCK_GITHUB_OAUTH_URL)
    expect(logSecurityEvent).toHaveBeenCalledWith('login_success', {
      userId: MOCK_USER_ID,
      path: 'silent_token_refresh',
    })
  })

  test('forwards the sanitized `next` param into the callback URL handed to Supabase', async () => {
    const supabaseMock = buildSupabaseMock()
    const signInSpy = vi.spyOn(supabaseMock.auth, 'signInWithOAuth')
    vi.mocked(createRouteHandlerClient).mockResolvedValue(supabaseMock as never)
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(signInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'github',
        options: expect.objectContaining({
          redirectTo: expect.stringContaining(
            '/auth/callback?next=%2Fboard%2Fabc',
          ),
          scopes: 'read:user user:email repo',
        }),
      }),
    )
  })

  // ─────────────────────────────────────── Branch A: open-redirect guard
  test('coerces protocol-relative `next` (//evil.com) to /boards', async () => {
    const supabaseMock = buildSupabaseMock()
    const signInSpy = vi.spyOn(supabaseMock.auth, 'signInWithOAuth')
    vi.mocked(createRouteHandlerClient).mockResolvedValue(supabaseMock as never)
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    await GET(buildRequest('?next=%2F%2Fevil.com%2Fpwn'))

    expect(signInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Fboards'),
        }),
      }),
    )
  })

  test('coerces backslash-prefixed `next` to /boards', async () => {
    const supabaseMock = buildSupabaseMock()
    const signInSpy = vi.spyOn(supabaseMock.auth, 'signInWithOAuth')
    vi.mocked(createRouteHandlerClient).mockResolvedValue(supabaseMock as never)
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    await GET(buildRequest('?next=%5Cevil'))

    expect(signInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Fboards'),
        }),
      }),
    )
  })

  test('coerces non-relative `next` (https://evil.com) to /boards', async () => {
    const supabaseMock = buildSupabaseMock()
    const signInSpy = vi.spyOn(supabaseMock.auth, 'signInWithOAuth')
    vi.mocked(createRouteHandlerClient).mockResolvedValue(supabaseMock as never)
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    await GET(buildRequest('?next=https%3A%2F%2Fevil.com'))

    expect(signInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Fboards'),
        }),
      }),
    )
  })

  // ─────────────────────────────────────── Branch B: attempt cap
  test('redirects to /login?error=token_refresh_failed when attempt exceeds the cap', async () => {
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc&attempt=2'))

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toContain(
      '/login?error=token_refresh_failed',
    )
    expect(logSecurityEvent).toHaveBeenCalledWith('login_failure', {
      error: 'refresh_attempt_cap_exceeded',
    })
  })

  test('treats a malformed attempt value as 1 (does not bail)', async () => {
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(
      buildRequest('?next=%2Fboard%2Fabc&attempt=garbage'),
    )

    // Should still hit the happy path since malformed clamps to 1.
    expect(response.headers.get('location')).toBe(MOCK_GITHUB_OAUTH_URL)
  })

  test('refuses a second refresh when the attempt cookie is already 1 and the query says 1', async () => {
    // Arrange: sessionStorage could not count, so the client sent attempt=1 again.
    const { GET } = await import('@/app/api/auth/github/refresh/route')
    const request = new NextRequest(
      'http://localhost:3008/api/auth/github/refresh?next=%2Fboard%2Fabc&attempt=1',
      { headers: { 'x-forwarded-for': '203.0.113.7' } },
    )
    request.cookies.set('gh_refresh_count', '1')

    // Act
    const response = await GET(request)

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toContain(
      '/login?error=token_refresh_failed',
    )
    expect(createRouteHandlerClient).not.toHaveBeenCalled()
  })

  test('records the first refresh on the redirect to GitHub', async () => {
    // Arrange
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    // Act
    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    // Assert
    expect(response.headers.get('location')).toBe(MOCK_GITHUB_OAUTH_URL)
    expect(response.headers.get('set-cookie')).toContain('gh_refresh_count=1')
  })

  // ─────────────────────────────────────── Branch C: rate limit
  test('redirects to /login?error=rate_limited when checkRateLimit denies (no error message reflected in URL)', async () => {
    vi.mocked(checkRateLimit).mockReturnValue({
      allowed: false,
      error: 'Too many sign-in requests. Please try again later.',
    })
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    const location = response.headers.get('location') ?? ''
    expect(location).toContain('/login?error=rate_limited')
    // Raw rate-limit error text must NOT be reflected back into the redirect
    // URL — keeps internal error strings out of the open-redirect surface.
    expect(location).not.toContain('message=')
  })

  // ─────────────────────────────────────── Branch D: no Supabase session
  test('redirects to /login?next=... when there is no Supabase user', async () => {
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock({
        getUser: async () => ({
          data: { user: null },
          error: { message: 'no session' },
        }),
      }) as never,
    )
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(response.headers.get('location')).toContain(
      '/login?next=%2Fboard%2Fabc',
    )
    // Happy path event must not fire when we bounce to /login.
    expect(logSecurityEvent).not.toHaveBeenCalledWith(
      'login_success',
      expect.anything(),
    )
  })

  // Value: protects=an AI agent cannot start a GitHub sign-in with its token;
  //   fails_when=the route accepts a session with a client_id; why_new=the
  //   route asks getUser itself, not getCachedClaims; seam=none;
  //   no_claim=none beyond protects
  test('redirects to /login?next=... for the token of an AI agent', async () => {
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock({
        claims: {
          sub: MOCK_USER_ID,
          client_id: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987',
        },
      }) as never,
    )
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(response.headers.get('location')).toBe(
      'http://localhost:3008/login?next=%2Fboard%2Fabc',
    )
  })

  // ─────────────────────────────────────── Branch F: signInWithOAuth error
  test('redirects to /login?error=oauth_failed when signInWithOAuth returns an error (provider message stays server-side)', async () => {
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock({
        signInWithOAuth: async () => ({
          data: { url: null },
          error: { message: 'github unreachable' },
        }),
      }) as never,
    )
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    const location = response.headers.get('location') ?? ''
    expect(location).toContain('/login?error=oauth_failed')
    // Provider error message must NOT leak into the redirect URL — Sentry
    // and the security audit log retain the full detail server-side.
    expect(location).not.toContain('message=')
    expect(logSecurityEvent).toHaveBeenCalledWith('login_failure', {
      error: 'github unreachable',
      path: 'silent_token_refresh',
    })
  })

  // ─────────────────────────────────────── Branch G: missing data.url
  test('redirects to /login?error=oauth_failed when Supabase returns no redirect URL', async () => {
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock({
        signInWithOAuth: async () => ({
          data: { url: null },
          error: null,
        }),
      }) as never,
    )
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(response.headers.get('location')).toContain(
      '/login?error=oauth_failed',
    )
  })

  // ─────────────────────────────────────── Branch H: unexpected exception
  test('redirects to /login?error=unexpected_error when an exception bubbles out', async () => {
    vi.mocked(createRouteHandlerClient).mockResolvedValue(
      buildSupabaseMock({
        getUser: async () => {
          throw new Error('something exploded')
        },
      }) as never,
    )
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    const response = await GET(buildRequest('?next=%2Fboard%2Fabc'))

    expect(response.headers.get('location')).toContain(
      '/login?error=unexpected_error',
    )
  })

  // ─────────────────────────────────────── default-next behavior
  test('defaults `next` to /boards when not provided', async () => {
    const supabaseMock = buildSupabaseMock()
    const signInSpy = vi.spyOn(supabaseMock.auth, 'signInWithOAuth')
    vi.mocked(createRouteHandlerClient).mockResolvedValue(supabaseMock as never)
    const { GET } = await import('@/app/api/auth/github/refresh/route')

    await GET(buildRequest(''))

    expect(signInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Fboards'),
        }),
      }),
    )
  })
})
