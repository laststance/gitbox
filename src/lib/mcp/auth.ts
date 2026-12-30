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

import { isAgentSession } from '@/lib/auth/is-agent-session'
import { env } from '@/lib/env'
import {
  AGENT_AUTH_TIME_LIMIT_MS,
  createAgentAuthClient,
} from '@/lib/supabase/server'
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
 * 2. {@link askWhoseConnection} asks Auth whether the connection still stands.
 *    The signature stays valid for up to an hour after the user pressed
 *    Disconnect.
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

  const { data: verified, error } =
    await createAgentAuthClient().auth.getClaims(bearerToken)
  if (error) return refuseOrThrow(error)
  if (!verified) return undefined
  const { claims } = verified
  // A browser session is no agent, and its token must not work here
  if (!isAgentSession(claims) || typeof claims.client_id !== 'string') {
    return undefined
  }

  const userId = await askWhoseConnection(bearerToken)
  // Both answers are about one token, so they name one user
  if (!userId || userId !== claims.sub) return undefined

  return {
    token: bearerToken,
    clientId: claims.client_id,
    // The scopes of Supabase Auth say which claims a token carries. What an
    // agent may do is the list of tools.
    scopes: [],
    expiresAt: claims.exp,
    extra: { userId },
  }
}

/**
 * Ask Supabase Auth for the user of an agent's token.
 *
 * `GET /oauth/userinfo` is the endpoint Auth has for OAuth clients. Not
 * `supabase.auth.getUser()`: it reads `GET /user`, which takes an agent's
 * token for the time being only ("this will be revisited soon to reject OAuth
 * client tokens on /user entirely", internal/api/api.go of Auth v2.200.0). On
 * the day it stops, every agent of every user would be told to sign in again.
 *
 * @param bearerToken - An agent's token whose signature was checked.
 * @returns The id of the user, or `undefined` when the connection is gone.
 * @throws {@link OAuthError} with `server_error` when Auth gave no answer.
 */
async function askWhoseConnection(
  bearerToken: string,
): Promise<string | undefined> {
  let refusalStatus: number | undefined
  try {
    const response = await fetch(
      `${env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/oauth/userinfo`,
      {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        },
        // Asked for every request: a kept answer would outlive a Disconnect
        cache: 'no-store',
        signal: AbortSignal.timeout(AGENT_AUTH_TIME_LIMIT_MS),
      },
    )
    if (response.ok) {
      const user: { sub?: unknown } = await response.json()
      return typeof user.sub === 'string' ? user.sub : undefined
    }
    refusalStatus = response.status
  } catch {
    // No answer, or one that is not JSON: there is no status, so the agent is
    // not told to sign in again
  }
  return refuseOrThrow({ status: refusalStatus })
}

/**
 * Tells a token Auth refused from an Auth that did not answer.
 *
 * @param error - What one of the two checks ended with.
 * @returns `undefined`, the "sign in" answer of {@link verifyAgentToken}.
 * @throws {@link OAuthError} with `server_error` when there was no answer.
 */
function refuseOrThrow(error: { status?: number }): undefined {
  if (didAuthRefuse(error)) return undefined
  throw new OAuthError(
    OAuthErrorCode.ServerError,
    'GitBox could not check the sign-in. Try again.',
  )
}
