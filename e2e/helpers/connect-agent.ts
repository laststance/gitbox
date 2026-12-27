import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { mintUserToken } from './agent-token'
import { createServiceRoleSupabaseClient } from './db-query'
import { E2E_SUPABASE_URL } from './supabase-url'

/**
 * An AI agent that signs in for the MCP server, played by the test.
 *
 * It does what Claude Code does: registers with Supabase Auth, asks for a
 * sign-in with PKCE and exchanges the code. Everything runs against the real
 * Auth service, so a spec that uses it passes `REAL_AUTH`.
 */

const AUTH_URL = `${E2E_SUPABASE_URL}/auth/v1`

/** The address of an agent that never sees a browser. Nothing listens there. */
const UNOPENED_CALLBACK_URL = 'http://127.0.0.1:9/callback'

/** What the token endpoint of Supabase Auth answers. */
interface TokenPair {
  accessToken: string
  refreshToken: string
}

/** A registered agent and the sign-in it has started. */
export interface AgentSignIn {
  clientId: string
  /** The id in the address of the consent page. */
  authorizationId: string
  /** Where the agent waits for the answer. */
  callbackUrl: string
  /** Proves in the exchange that the same agent asked. */
  codeVerifier: string
}

/**
 * Listen the way an agent does while its user is in the browser.
 *
 * @returns The address to register, and `close` for the end of the spec.
 * @example
 * const callback = await listenAsAgent() // => { url: 'http://127.0.0.1:53121/callback', close }
 */
export async function listenAsAgent(): Promise<{
  url: string
  close: () => void
}> {
  const server = createServer((_request, response) => {
    response.setHeader('content-type', 'text/html')
    response.end('Back at the agent')
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/callback`,
    close: () => server.close(),
  }
}

/**
 * Register an agent and start its sign-in.
 *
 * @param agentName - What the agent calls itself.
 * @param callbackUrl - Where it waits, see {@link listenAsAgent}.
 * @param clientId - An agent that is registered already, to sign in again.
 * @returns The open request; the user has not been asked yet.
 * @example
 * const signIn = await startAgentSignIn('Claude Code (gitbox)', callback.url)
 * await page.goto(`/oauth/consent?authorization_id=${signIn.authorizationId}`)
 */
export async function startAgentSignIn(
  agentName: string,
  callbackUrl: string,
  clientId?: string,
): Promise<AgentSignIn> {
  const agentId = clientId ?? (await registerAgent(agentName, callbackUrl))
  const codeVerifier = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: agentId,
    redirect_uri: callbackUrl,
    code_challenge: createHash('sha256')
      .update(codeVerifier)
      .digest('base64url'),
    code_challenge_method: 'S256',
    state: 'state-of-the-agent',
  })
  // Auth sends the browser to the Site URL of the stack. The server under
  // test may listen on another port, so only the id is taken from there.
  const response = await fetch(`${AUTH_URL}/oauth/authorize?${query}`, {
    redirect: 'manual',
  })
  const consentAddress = response.headers.get('location')
  const authorizationId =
    consentAddress &&
    new URL(consentAddress).searchParams.get('authorization_id')
  if (!authorizationId) {
    throw new Error(`startAgentSignIn failed: HTTP ${response.status}`)
  }
  return { clientId: agentId, authorizationId, callbackUrl, codeVerifier }
}

/** Dynamic client registration (RFC 7591), as an agent does it by itself. */
async function registerAgent(
  agentName: string,
  callbackUrl: string,
): Promise<string> {
  const response = await fetch(`${AUTH_URL}/oauth/clients/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: agentName,
      redirect_uris: [callbackUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  })
  if (!response.ok) {
    throw new Error(`registerAgent failed: ${await response.text()}`)
  }
  const { client_id: clientId } = (await response.json()) as {
    client_id: string
  }
  return clientId
}

/**
 * Exchange what the token endpoint takes for a pair of tokens.
 *
 * @param fields - The form fields besides the client id.
 * @param clientId - The agent.
 * @returns The status, and the tokens when it is 200.
 */
async function askForTokens(
  fields: Record<string, string>,
  clientId: string,
): Promise<{ status: number; tokens: TokenPair | null }> {
  const response = await fetch(`${AUTH_URL}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...fields, client_id: clientId }),
  })
  if (!response.ok) return { status: response.status, tokens: null }
  const body = (await response.json()) as {
    access_token: string
    refresh_token: string
  }
  return {
    status: response.status,
    tokens: {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
    },
  }
}

/**
 * Finish a sign-in with the code from the callback address.
 *
 * @param signIn - What {@link startAgentSignIn} returned.
 * @param code - The code the user's answer brought.
 * @returns The agent's tokens.
 */
export async function exchangeCode(
  signIn: AgentSignIn,
  code: string,
): Promise<TokenPair> {
  const { status, tokens } = await askForTokens(
    {
      grant_type: 'authorization_code',
      code,
      redirect_uri: signIn.callbackUrl,
      code_verifier: signIn.codeVerifier,
    },
    signIn.clientId,
  )
  if (!tokens) throw new Error(`exchangeCode failed: HTTP ${status}`)
  return tokens
}

/**
 * Renew an access token, as an agent does after an hour.
 *
 * @param clientId - The agent.
 * @param refreshToken - Its refresh token.
 * @returns The status, and the new tokens when it is 200.
 */
export async function renewTokens(
  clientId: string,
  refreshToken: string,
): Promise<{ status: number; tokens: TokenPair | null }> {
  return askForTokens(
    { grant_type: 'refresh_token', refresh_token: refreshToken },
    clientId,
  )
}

/**
 * Connect an agent to an account without a page: the user's answer goes to
 * Supabase Auth directly. For specs about the tools, not about the sign-in.
 *
 * @param userId - A seeded user.
 * @param agentName - What the agent calls itself.
 * @param callbackUrl - The address to register, for an agent that signs in
 *   again in a browser later.
 * @returns The agent and its tokens.
 * @example
 * const agent = await connectAgent(TEST_USER_ID, 'mcp-api.spec')
 */
export async function connectAgent(
  userId: string,
  agentName: string,
  callbackUrl: string = UNOPENED_CALLBACK_URL,
): Promise<{ clientId: string } & TokenPair> {
  const signIn = await startAgentSignIn(agentName, callbackUrl)
  const headers = {
    authorization: `Bearer ${mintUserToken(userId)}`,
    'content-type': 'application/json',
  }
  const requestUrl = `${AUTH_URL}/oauth/authorizations/${signIn.authorizationId}`
  // Reading the request binds it to this user; the answer needs that
  await fetch(requestUrl, { headers })
  const response = await fetch(`${requestUrl}/consent`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'approve' }),
  })
  if (!response.ok) {
    throw new Error(`connectAgent failed: ${await response.text()}`)
  }
  const { redirect_url: address } = (await response.json()) as {
    redirect_url: string
  }
  const code = new URL(address).searchParams.get('code')
  if (!code) throw new Error('connectAgent failed: no code in the answer')
  return {
    clientId: signIn.clientId,
    ...(await exchangeCode(signIn, code)),
  }
}

/**
 * Delete agents, and with them their connections and tokens.
 *
 * @param clientIds - The agents a spec registered.
 */
export async function removeAgents(clientIds: string[]): Promise<void> {
  const { auth } = createServiceRoleSupabaseClient()
  for (const clientId of clientIds) {
    const { error } = await auth.admin.oauth.deleteClient(clientId)
    if (error) throw new Error(`removeAgents failed: ${error.message}`)
  }
}
