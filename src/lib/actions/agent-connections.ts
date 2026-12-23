/**
 * Agent Connection Actions
 *
 * What a user decides about an AI agent that wants to use the MCP server with
 * their account: Allow and Deny on `/oauth/consent`, Disconnect on
 * `/account`. Supabase Auth keeps the connections; these actions tell it what
 * the user pressed. They run with the browser session of that user, and the
 * token of an agent is no such session ({@link getCachedClaims}).
 */

'use server'

import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'
import { ActionUserError, type ActionResult } from '@/lib/actions/types'
import {
  AGENT_REQUEST_GONE_MESSAGE,
  AUTH_SILENT_MESSAGE,
} from '@/lib/constants/agent-connections'
import { isAgentReturnAddress } from '@/lib/utils/agent-return-address'
import { didAuthRefuse } from '@/lib/utils/did-auth-refuse'
import {
  agentClientIdSchema,
  authorizationIdSchema,
} from '@/lib/validations/agent-connections'

/** Where the browser goes next: back to the agent, with the answer. */
interface AgentReturn {
  returnAddress: string
}

/**
 * Answer an agent's request to connect.
 *
 * @param authorizationId - The id in the address of the consent page.
 * @param decision - What the user pressed.
 * @returns The address the agent waits at, or the sentence for the page.
 */
async function answerAgent(
  authorizationId: string,
  decision: 'allow' | 'deny',
): Promise<ActionResult<AgentReturn>> {
  return withAuthResultRateLimit('agentConnection', async (supabase) => {
    // The id becomes part of an address at Supabase Auth, and the client
    // library does not encode it: anything but a plain id stops here
    const parsedId = authorizationIdSchema.safeParse(authorizationId)
    if (!parsedId.success) throw new ActionUserError(AGENT_REQUEST_GONE_MESSAGE)

    const { oauth } = supabase.auth
    const options = { skipBrowserRedirect: true }
    const { data, error } =
      decision === 'allow'
        ? await oauth.approveAuthorization(parsedId.data, options)
        : await oauth.denyAuthorization(parsedId.data, options)
    if (error) {
      throw new ActionUserError(
        didAuthRefuse(error) ? AGENT_REQUEST_GONE_MESSAGE : AUTH_SILENT_MESSAGE,
      )
    }
    if (!isAgentReturnAddress(data.redirect_url)) {
      throw new Error('Supabase Auth answered an address GitBox does not open')
    }
    return { returnAddress: data.redirect_url }
  })
}

/**
 * Allow an agent to use the MCP server as the signed-in user.
 *
 * Called by {@link AgentConsent} for the button Allow. A second press for the
 * same request is refused by Supabase Auth, which uses an id once.
 *
 * @param authorizationId - The id in the address of the consent page.
 * @returns The address to open, which carries the code for the agent, or the
 *   sentence to show.
 * @example
 * const result = await allowAgent(authorizationId)
 * if (result.success) window.location.assign(result.data.returnAddress)
 */
export async function allowAgent(
  authorizationId: string,
): Promise<ActionResult<AgentReturn>> {
  return answerAgent(authorizationId, 'allow')
}

/**
 * Turn an agent away.
 *
 * Called by {@link AgentConsent} for the button Deny. Nothing is stored; the
 * address tells the agent `error=access_denied`.
 *
 * @param authorizationId - The id in the address of the consent page.
 * @returns The address to open, or the sentence to show.
 * @example
 * const result = await denyAgent(authorizationId)
 */
export async function denyAgent(
  authorizationId: string,
): Promise<ActionResult<AgentReturn>> {
  return answerAgent(authorizationId, 'deny')
}

/**
 * End the connection of one agent.
 *
 * Called by {@link ConnectedAgents} for the button Disconnect. Supabase Auth
 * ends every session of that agent for this user, so its next call of the MCP
 * server is answered 401. An agent that another tab has disconnected already
 * counts as disconnected.
 *
 * @param clientId - The agent, as `listGrants` names it.
 * @returns Whether it is disconnected, or the sentence to show.
 * @example
 * const result = await disconnectAgent('8ffec7f0-3d75-4153-b24a-7ef4d6bca987')
 */
export async function disconnectAgent(
  clientId: string,
): Promise<ActionResult<null>> {
  return withAuthResultRateLimit('agentConnection', async (supabase) => {
    const { error } = await supabase.auth.oauth.revokeGrant({
      clientId: agentClientIdSchema.parse(clientId),
    })
    if (!error || error.code === 'oauth_consent_not_found') return null
    throw didAuthRefuse(error)
      ? error
      : new ActionUserError(AUTH_SILENT_MESSAGE)
  })
}
