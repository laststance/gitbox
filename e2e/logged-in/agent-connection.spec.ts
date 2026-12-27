/**
 * Agent Connection E2E Tests
 *
 * The whole way of an AI agent into the MCP server: it is refused, finds out
 * where to sign in, registers, the user allows it in the browser, it calls a
 * tool, renews its token, and is disconnected again. Supabase Auth, the pages
 * and the MCP server all run for real.
 *
 * The browser session is the fixture user, so the sign-in with GitHub is not
 * part of this. That a signed-out visitor comes back to the consent page is
 * tested in `src/tests/unit/proxy-signed-out-access.test.ts` and
 * `src/tests/unit/lib/actions/sign-in-redirect.test.ts`.
 */

import { test, expect } from '../fixtures/coverage'
import { callMcpTool, postToMcp } from '../helpers/call-mcp-tool'
import {
  connectAgent,
  exchangeCode,
  listenAsAgent,
  removeAgents,
  renewTokens,
  startAgentSignIn,
} from '../helpers/connect-agent'
import {
  BOARD_IDS,
  OTHER_USER,
  REAL_AUTH,
  TEST_USER_ID,
} from '../helpers/db-query'
import { serverFetch } from '../helpers/server-fetch'
import { E2E_SUPABASE_URL } from '../helpers/supabase-url'

const AGENT_NAME = 'Claude Code (agent-connection.spec)'

test.describe('Agent connection', REAL_AUTH, () => {
  /** Where the agent of a test waits for the browser. */
  let callback: Awaited<ReturnType<typeof listenAsAgent>>
  /** Agents a test registered, deleted after it. */
  let agentIds: string[] = []

  test.beforeAll(async () => {
    callback = await listenAsAgent()
  })

  test.afterAll(() => {
    callback.close()
  })

  test.beforeEach(() => {
    agentIds = []
  })

  test.afterEach(async () => {
    await removeAgents(agentIds)
  })

  // Value: protects=an agent that knows only the address of the MCP server
  //   finds the sign-in; fails_when=the 401 names no address, or that address
  //   asks for a session; why_new=the server had one shared token; seam=none;
  //   no_claim=that every agent reads the header
  test('an agent without a token is told where to sign in', async () => {
    // Act
    const refusal = await postToMcp('list_boards', {}, undefined)
    const challenge = refusal.headers.get('www-authenticate') ?? ''
    const metadataAddress = /resource_metadata="([^"]+)"/.exec(challenge)?.[1]
    const metadata = await fetch(metadataAddress!)

    // Assert
    expect(refusal.status).toBe(401)
    expect(refusal.headers.get('cache-control')).toBe('no-store')
    expect(new URL(metadataAddress!).pathname).toBe(
      '/.well-known/oauth-protected-resource/api/mcp',
    )
    expect(metadata.status).toBe(200)
    const { origin } = new URL(metadataAddress!)
    expect(await metadata.json()).toEqual({
      resource: `${origin}/api/mcp`,
      authorization_servers: [`${E2E_SUPABASE_URL}/auth/v1`],
    })
  })

  test('a user allows an agent, which works on their boards until they disconnect it', async ({
    page,
  }) => {
    // Arrange
    const signIn = await startAgentSignIn(AGENT_NAME, callback.url)
    agentIds.push(signIn.clientId)

    // Act 1: the user reads who asks, and allows it
    await page.goto(`/oauth/consent?authorization_id=${signIn.authorizationId}`)
    await expect(page.getByText(AGENT_NAME)).toBeVisible()
    await expect(
      page.getByText(`this computer (${new URL(callback.url).host})`),
    ).toBeVisible()
    await expect(
      page.getByText(
        'Add public repositories, move cards, save links and add text to notes',
      ),
    ).toBeVisible()
    await expect(
      page.getByText(
        'It cannot delete a board, a card or a note, and it cannot approve a v1 plan.',
      ),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Allow' }).click()
    await page.waitForURL(`${callback.url}*`)

    // Assert 1: the agent has a code it can exchange, for the state it sent
    const answer = new URL(page.url()).searchParams
    expect(answer.get('state')).toBe('state-of-the-agent')
    const tokens = await exchangeCode(signIn, answer.get('code')!)

    // Act 2: it calls a tool, renews its token and calls again
    const boards = await callMcpTool('list_boards', {}, tokens.accessToken)
    const renewed = await renewTokens(signIn.clientId, tokens.refreshToken)
    const boardsAfterRenewal = await callMcpTool(
      'list_boards',
      {},
      renewed.tokens!.accessToken,
    )

    // Assert 2: the boards of the user who pressed Allow
    const boardIds = (boards['boards'] as { id: string }[]).map(({ id }) => id)
    expect(boardIds).toContain(BOARD_IDS.testBoard)
    expect(boardIds).not.toContain(OTHER_USER.boardId)
    expect(boardsAfterRenewal).toEqual(boards)

    // Act 3: the user disconnects it on the account page
    await page.goto('/account')
    const disconnect = page.getByRole('button', {
      name: `Disconnect ${AGENT_NAME}`,
    })
    await disconnect.click()
    await expect(disconnect).toBeHidden()

    // Assert 3: the token it still holds is refused at once
    const refusal = await postToMcp(
      'list_boards',
      {},
      renewed.tokens!.accessToken,
    )
    expect(refusal.status).toBe(401)
    const renewalAfterwards = await renewTokens(
      signIn.clientId,
      renewed.tokens!.refreshToken,
    )
    expect(renewalAfterwards.status).toBe(400)
  })

  test('an agent that was allowed before is let in without a question', async ({
    page,
  }) => {
    // Arrange
    const agent = await connectAgent(TEST_USER_ID, AGENT_NAME, callback.url)
    agentIds.push(agent.clientId)
    const signIn = await startAgentSignIn(
      AGENT_NAME,
      callback.url,
      agent.clientId,
    )

    // Act
    await page.goto(`/oauth/consent?authorization_id=${signIn.authorizationId}`)

    // Assert
    await page.waitForURL(`${callback.url}*`)
    expect(new URL(page.url()).searchParams.get('code')).toBeTruthy()
  })

  test('a user turns an agent away, and it is not connected', async ({
    page,
  }) => {
    // Arrange
    const signIn = await startAgentSignIn(AGENT_NAME, callback.url)
    agentIds.push(signIn.clientId)

    // Act
    await page.goto(`/oauth/consent?authorization_id=${signIn.authorizationId}`)
    await page.getByRole('button', { name: 'Deny' }).click()
    await page.waitForURL(`${callback.url}*`)

    // Assert
    const answer = new URL(page.url()).searchParams
    expect(answer.get('error')).toBe('access_denied')
    expect(answer.get('code')).toBeNull()
    await page.goto('/account')
    await expect(page.getByText('No agent is connected.')).toBeVisible()
  })

  // Value: protects=a link cannot make the reader's session call another
  //   endpoint of Supabase Auth; fails_when=the id reaches the client library
  //   unchecked; why_new=the library writes it into a path as it is;
  //   seam=none; no_claim=none beyond protects
  for (const [what, authorizationId] of [
    ['was never made', 'a'.repeat(32)],
    ['names another address', '../../user/oauth/grants'],
    ['is missing', ''],
  ] as const) {
    test(`a request that ${what} gets a sentence and no buttons`, async ({
      page,
    }) => {
      await page.goto(
        `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`,
      )

      await expect(
        page.getByText(
          'This request is no longer valid. Start again from your agent.',
        ),
      ).toBeVisible()
      await expect(page.getByRole('button')).toHaveCount(0)
    })
  }

  test('the session of a browser is no key to the MCP server', async ({
    context,
  }) => {
    // Arrange: the access token this browser is signed in with
    const cookies = await context.cookies()
    const session = JSON.parse(
      decodeURIComponent(
        cookies.find(({ name }) => name.endsWith('-auth-token'))!.value,
      ),
    ) as { access_token: string }

    // Act
    const refusal = await postToMcp('list_boards', {}, session.access_token)

    // Assert
    expect(refusal.status).toBe(401)
  })

  test('the address of the sign-in is readable from a page of another site', async () => {
    const preflight = await serverFetch(
      '/.well-known/oauth-protected-resource/api/mcp',
      { method: 'OPTIONS' },
    )

    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
  })
})
