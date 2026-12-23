/**
 * Whether Supabase Auth answered a request with a no, as opposed to being
 * down, slow or over its own limit.
 *
 * The two need different answers. An agent that is told "not signed in"
 * throws its sign-in away and asks its user again, which must not happen
 * because Auth had a bad minute. Called by {@link verifyAgentToken}, by the
 * consent page and by the Server Actions behind it.
 *
 * @param error - The error a call of `supabase.auth` returned, or the HTTP
 *   status of an endpoint of Auth that was asked directly.
 * @returns
 * - `true` for a 4xx of Auth and for a token that was refused locally
 * - `false` for a 5xx, a 429, a timeout or no answer at all
 * @example
 * didAuthRefuse(new AuthApiError('Session does not exist', 403, 'session_not_found')) // => true
 * didAuthRefuse(new AuthRetryableFetchError('fetch failed', 0))                       // => false
 * didAuthRefuse({ status: undefined })                                               // => false
 */
export function didAuthRefuse(error: { status?: number }): boolean {
  const { status } = error
  return status !== undefined && status >= 400 && status < 500 && status !== 429
}
