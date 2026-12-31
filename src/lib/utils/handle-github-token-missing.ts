/**
 * Silent GitHub Token Refresh Trigger
 *
 * Client-side helper called when a Server Action returns
 * `errorCode: 'GITHUB_TOKEN_MISSING'`. Redirects the browser to the
 * `/api/auth/github/refresh` route, which re-initiates GitHub OAuth and
 * returns the user to the original page once a fresh provider token
 * cookie is in place.
 *
 * Three layers of idempotency keep this safe:
 *  1. Module-level `isRefreshInFlight` flag prevents duplicate redirects
 *     if multiple catalog consumers receive the same token error together.
 *  2. `sessionStorage` counter persists across the OAuth round-trip so
 *     that if a refresh fails to land a usable token, the next visit
 *     surfaces a hard error to the user instead of looping forever.
 *  3. The refresh route records the same visit in an httpOnly cookie, so
 *     a browser that cannot use sessionStorage is still capped.
 *
 * Cleanup: callers MUST invoke `clearGitHubRefreshAttempts()` whenever a
 * GitHub Server Action succeeds, so the counter resets after the token
 * starts working again.
 *
 * @example
 *   const result = await getAuthenticatedRepositoryCatalog()
 *   if (result.success) {
 *     clearGitHubRefreshAttempts()
 *     return result.data
 *   }
 *   if (result.errorCode === 'GITHUB_TOKEN_MISSING') {
 *     handleGitHubTokenMissing(window.location.pathname)
 *     return undefined
 *   }
 */

import { TOKEN_REFRESH_FAILED_ERROR } from '@/lib/utils/refresh-attempt-cookie'

/** Route that signs the user in with GitHub again and leads back to `next`. */
const GITHUB_REFRESH_ROUTE = '/api/auth/github/refresh'

const REFRESH_ATTEMPTS_STORAGE_KEY = 'gh_refresh_attempts'

/**
 * Page-lifetime lock preventing duplicate redirects when many hooks see
 * the same `GITHUB_TOKEN_MISSING` error simultaneously. The browser-level
 * navigation triggered by `window.location.href = ...` is asynchronous, so
 * subsequent calls within the same JS tick must short-circuit until the
 * page actually navigates away (and the module is re-evaluated).
 */
let isRefreshInFlight = false

/**
 * Trigger silent re-authentication by navigating to the refresh route.
 *
 * @param currentPath - Path to return to after OAuth (e.g., '/board/abc').
 *   Forwarded as `?next=<path>` and ultimately validated server-side.
 * @returns
 *   - `true` when the handler took over (either initiated a redirect now,
 *     or another redirect is already in flight from a sibling hook).
 *     Caller should NOT set error UI state — the page is unloading.
 *   - `false` when the handler is a no-op for environmental reasons (SSR,
 *     iframe context). Caller SHOULD fall through to its existing error UI.
 *
 * @example
 *   const handled = handleGitHubTokenMissing(window.location.pathname)
 *   if (!handled) setReposError(result.error)
 */
export function handleGitHubTokenMissing(currentPath: string): boolean {
  if (typeof window === 'undefined') return false
  if (isRefreshInFlight) return true

  // Embedded contexts (Storybook test orchestrator, third-party iframe
  // embeds) cannot have window.location.href reassigned without breaking
  // the parent. Fall back to the surrounding error UI in those cases.
  if (window.parent !== window) return false

  isRefreshInFlight = true

  // sessionStorage can throw in Safari private mode or when quota is exceeded.
  // This visit still counts: the refresh route stores it in an httpOnly cookie.
  let nextAttempt = 1
  try {
    const previousAttemptsRaw = window.sessionStorage.getItem(
      REFRESH_ATTEMPTS_STORAGE_KEY,
    )
    const previousAttempts =
      previousAttemptsRaw === null
        ? 0
        : parseStoredAttempts(previousAttemptsRaw)
    nextAttempt = previousAttempts + 1
    window.sessionStorage.setItem(
      REFRESH_ATTEMPTS_STORAGE_KEY,
      String(nextAttempt),
    )
  } catch {
    // Storage unavailable. Leave the query at 1. The cookie caps the next visit.
  }

  const params = new URLSearchParams()
  params.set('next', currentPath)
  // The server treats a missing `attempt` param as 1, so we only emit it
  // on the second visit. Keeps the happy-path URL clean.
  if (nextAttempt > 1) {
    params.set('attempt', String(nextAttempt))
  }
  window.location.href = `${GITHUB_REFRESH_ROUTE}?${params.toString()}`
  return true
}

/**
 * Leads the user through the sign-in with GitHub again, because they pressed
 * a button that says so. Offered by {@link notifyGitHubSignInNeeded}.
 *
 * {@link handleGitHubTokenMissing} is for a sign-in nobody asked for, and
 * counts in sessionStorage to end a loop. A press is no loop, and a count it
 * left behind would refuse the next silent sign-in of this tab. The cookie of
 * the route counts both: a second visit within ten minutes that brought no
 * working token ends on the login page, which says why.
 *
 * @param returnPath - Path to come back to, without a query.
 * @example
 * signInToGitHubAgain('/board/abc')
 * // opens /api/auth/github/refresh?next=%2Fboard%2Fabc
 */
export function signInToGitHubAgain(returnPath: string): void {
  const params = new URLSearchParams({ next: returnPath })
  window.location.href = `${GITHUB_REFRESH_ROUTE}?${params.toString()}`
}

/**
 * Gets a new GitHub token for the page on the screen, which the server drew
 * without one. Called by {@link SilentTokenRefresh} when it is mounted.
 *
 * It counts nothing: the server reads the cookie of the route and does not
 * draw that component again while a refresh has just been tried. The page
 * gives its place in the history away, or Back would lead to a page that
 * waits for nothing.
 *
 * @example
 * // on /inbox?q=git
 * refreshGitHubTokenOfPage()
 * // opens /api/auth/github/refresh?next=%2Finbox%3Fq%3Dgit
 */
export function refreshGitHubTokenOfPage(): void {
  const { pathname, search } = window.location
  const params = new URLSearchParams({ next: `${pathname}${search}` })
  window.location.replace(`${GITHUB_REFRESH_ROUTE}?${params.toString()}`)
}

/**
 * Reset the refresh attempt counter.
 *
 * Call this from any GitHub Server Action success path so the counter
 * does not carry over from a previous failed refresh into a fresh tab
 * session.
 *
 * @example
 *   const result = await getAuthenticatedRepositoryCatalog()
 *   if (result.success) {
 *     clearGitHubRefreshAttempts()
 *     return result.data
 *   }
 */
export function clearGitHubRefreshAttempts(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(REFRESH_ATTEMPTS_STORAGE_KEY)
  } catch {
    // Storage may throw in Safari private mode; safe to ignore.
  }
}

/**
 * Drops the silent-refresh counter after the refresh route has given up.
 *
 * The route redirects to `/login?error=token_refresh_failed` once the
 * attempt count passes the cap, but the counter that produced that
 * attempt stays in sessionStorage. The next visit would send `attempt=3`
 * and be refused again. The login page calls this when it shows that
 * error, so the next refresh starts at 1.
 *
 * @param error - The `error` query of the login page, or null when there is none.
 * @returns Nothing. The counter is removed only for this error.
 * @example
 * clearRefreshAttemptsAfterFailedRefresh('token_refresh_failed')
 */
export function clearRefreshAttemptsAfterFailedRefresh(
  error: string | null,
): void {
  // Other login errors are not the attempt cap. Leave the counter.
  if (error !== TOKEN_REFRESH_FAILED_ERROR) return
  clearGitHubRefreshAttempts()
}

/**
 * Defensive parse for a sessionStorage value that may have been tampered
 * with or polluted across versions. Coerces invalid input to 0.
 *
 * @param raw - The raw string read from sessionStorage.
 * @returns
 *   - A non-negative integer when `raw` parses cleanly.
 *   - `0` for `NaN`, negatives, or otherwise unparseable input.
 *
 * @example
 *   parseStoredAttempts('1')   // => 1
 *   parseStoredAttempts('abc') // => 0
 *   parseStoredAttempts('-5')  // => 0
 */
function parseStoredAttempts(raw: string): number {
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}
