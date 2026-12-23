/** The claims {@link isAgentSession} looks at. Any decoded JWT fits. */
interface TokenClaims {
  sub?: string
  client_id?: unknown
}

/**
 * Whether a set of JWT claims belongs to an AI agent and not to a browser.
 *
 * Supabase Auth hands an agent that a user approved a token of that user's
 * own: same `sub`, same `role`. Only the `client_id` claim tells the two
 * apart, and a browser session never carries it. Such a token opens the MCP
 * server (`/api/mcp`) and nothing else, so whoever reads a session asks this
 * first: {@link getCachedClaims}, `src/proxy.ts` and
 * `GET /api/auth/github/refresh`. The tables ask the same question in their
 * `<table>_refuses_oauth_clients` policies.
 *
 * @param claims - Claims of a token whose signature was checked.
 * @returns
 * - `true` when the token was issued to an OAuth client (an agent)
 * - `false` for the session of a browser
 * @example
 * isAgentSession({ sub: 'user-1', client_id: '8ffec7f0-…' }) // => true
 * isAgentSession({ sub: 'user-1' })                          // => false
 */
export function isAgentSession(claims: TokenClaims): boolean {
  return claims.client_id !== undefined && claims.client_id !== null
}
