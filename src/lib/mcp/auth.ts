/**
 * Who is calling the MCP server
 *
 * `/api/mcp` works on the service-role client, so nothing behind this check
 * asks again whose boards they are. It turns the bearer of a request into the
 * user who let that agent connect, or into a refusal, before MCP
 * initialization and before any tool.
 */

import {
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
} from '@modelcontextprotocol/server'
import type { AuthError } from '@supabase/supabase-js'

import { isAgentSession } from '@/lib/auth/is-agent-session'
import { createAgentAuthClient } from '@/lib/supabase/server'
import { didAuthRefuse } from '@/lib/utils/did-auth-refuse'

/**
 * Verify the access token an agent sent with a request.
 *
 * Given to `withMcpAuth` in `src/app/api/mcp/route.ts`, which calls it for
 * every request. Two checks, in this order:
 *
 * 1. `getClaims` checks the signature and the expiry against the public keys
 *    of Supabase Auth, without asking Auth. A made-up token stops here, and
 *    so does the session of a browser, which has no `client_id`.
 * 2. `getUser` asks Auth whether the connection still stands. The signature
 *    stays valid for up to an hour after the user pressed Disconnect.
 *
 * @param bearerToken - What stood after `Bearer`, if anything did.
 * @returns
 * - The agent's `clientId`, with the user's id in `extra.userId`
 * - `undefined` when the caller has to sign in; `withMcpAuth` answers 401
 * @throws {@link OAuthError} with `server_error` when Auth gave no answer:
 *   `withMcpAuth` answers 500, and the agent keeps its sign-in.
 * @example
 * withMcpAuth(serveAgent, (_request, bearer) => verifyAgentToken(bearer), { required: true })
 */
export async function verifyAgentToken(
  bearerToken: string | undefined,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined

  const { auth } = createAgentAuthClient()

  const { data: verified, error: claimsError } =
    await auth.getClaims(bearerToken)
  if (claimsError) return refuseOrThrow(claimsError)
  if (!verified) return undefined
  const { claims } = verified
  // A browser session is no agent, and its token must not work here
  if (!isAgentSession(claims) || typeof claims.client_id !== 'string') {
    return undefined
  }

  const { data, error: userError } = await auth.getUser(bearerToken)
  if (userError) return refuseOrThrow(userError)
  // Both answers are about one token, so they name one user
  if (!data.user || data.user.id !== claims.sub) return undefined

  return {
    token: bearerToken,
    clientId: claims.client_id,
    // The scopes of Supabase Auth say which claims a token carries. What an
    // agent may do is the list of tools.
    scopes: [],
    expiresAt: claims.exp,
    extra: { userId: data.user.id },
  }
}

/**
 * Tells a token Auth refused from an Auth that did not answer.
 *
 * @param error - The error of one of the two checks.
 * @returns `undefined`, the "sign in" answer of {@link verifyAgentToken}.
 * @throws {@link OAuthError} with `server_error` when there was no answer.
 */
function refuseOrThrow(error: AuthError): undefined {
  if (didAuthRefuse(error)) return undefined
  throw new OAuthError(
    OAuthErrorCode.ServerError,
    'GitBox could not check the sign-in. Try again.',
  )
}
