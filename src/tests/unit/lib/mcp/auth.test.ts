/**
 * Unit Tests: verifyAgentToken()
 *
 * Whom the MCP server lets in. Everything behind this check runs on the
 * service-role client as the user it names, so a wrong answer here opens a
 * stranger's boards. Supabase Auth is a stand-in: that it really refuses the
 * token of a disconnected agent is tested in
 * `e2e/logged-in/agent-connection.spec.ts`.
 *
 * @see src/lib/mcp/auth.ts
 */

import { OAuthError } from '@modelcontextprotocol/server'
import {
  AuthInvalidJwtError,
  AuthRetryableFetchError,
} from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { verifyAgentToken } from '@/lib/mcp/auth'

const { getClaims } = vi.hoisted(() => ({ getClaims: vi.fn() }))

/** Stands in for `fetch`, which asks Supabase Auth the second question. */
const askAuth = vi.fn<typeof fetch>()

vi.mock('@/lib/supabase/server', () => ({
  AGENT_AUTH_TIME_LIMIT_MS: 5_000,
  createAgentAuthClient: () => ({ auth: { getClaims } }),
}))

vi.mock('@/lib/env', () => ({
  env: {
    SUPABASE_URL: 'http://auth.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://public.test',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fake-anon-key',
  },
}))

const USER_ID = '00000000-0000-0000-0000-000000000001'
const CLIENT_ID = '8ffec7f0-3d75-4153-b24a-7ef4d6bca987'
const EXPIRY_SECONDS = 1_983_812_996

/** Supabase Auth finds the signature good and the connection standing. */
function acceptToken(claims: Record<string, unknown>): void {
  getClaims.mockResolvedValue({
    data: { claims: { sub: USER_ID, exp: EXPIRY_SECONDS, ...claims } },
    error: null,
  })
  askAuth.mockResolvedValue(Response.json({ sub: USER_ID }))
}

/** Supabase Auth answers the second question with a status of its own. */
const answerWithStatus = (status: number) => async (): Promise<Response> =>
  Promise.resolve(Response.json({}, { status }))

describe('verifyAgentToken()', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('fetch', askAuth)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('names the user and the agent of a token that stands', async () => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toEqual({
      token: 'fake-agent-token',
      clientId: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987',
      scopes: [],
      expiresAt: 1_983_812_996,
      extra: { userId: '00000000-0000-0000-0000-000000000001' },
    })
  })

  test('asks nobody when no token was sent', async () => {
    // Act
    const agent = await verifyAgentToken(undefined)

    // Assert
    expect(agent).toBeUndefined()
    expect(getClaims).not.toHaveBeenCalled()
  })

  // Value: protects=a made-up token never reaches Supabase Auth or a tool;
  //   fails_when=a refused signature is let in; why_new=the server had one
  //   shared token; seam=none; no_claim=the signature check of the library
  test('refuses a token whose signature is wrong, without asking Supabase Auth', async () => {
    // Arrange
    getClaims.mockResolvedValue({
      data: null,
      error: new AuthInvalidJwtError('Invalid JWT signature'),
    })

    // Act
    const agent = await verifyAgentToken('fake-token')

    // Assert
    expect(agent).toBeUndefined()
    expect(askAuth).not.toHaveBeenCalled()
  })

  // Value: protects=a token taken from a browser is no key to the tools, which
  //   skip row level security; fails_when=claims without client_id are let in;
  //   why_new=the server had one shared token; seam=none; no_claim=none beyond
  //   protects
  test('refuses the session of a browser', async () => {
    // Arrange
    acceptToken({})

    // Act
    const agent = await verifyAgentToken('fake-browser-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  test('refuses an agent the user has disconnected', async () => {
    // Arrange: the signature is good for up to an hour after that
    acceptToken({ client_id: CLIENT_ID })
    askAuth.mockImplementation(answerWithStatus(403))

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  test('refuses a token when its two checks name two users', async () => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })
    askAuth.mockResolvedValue(
      Response.json({ sub: '00000000-0000-0000-0000-000000000002' }),
    )

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  // Value: protects=an outage of Supabase Auth does not sign every agent out;
  //   fails_when=no answer is told as "sign in"; why_new=the shared token
  //   asked nobody; seam=none; no_claim=what an agent does with a 500
  test.each<[string, () => Promise<Response>]>([
    ['is down', answerWithStatus(502)],
    [
      'does not answer',
      async () =>
        Promise.reject(
          new DOMException(
            'The operation was aborted due to timeout',
            'TimeoutError',
          ),
        ),
    ],
    ['breaks', answerWithStatus(500)],
    ['is over its limit', answerWithStatus(429)],
  ])('reports a server error when Supabase Auth %s', async (_what, answer) => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })
    askAuth.mockImplementation(answer)

    // Act
    const attempt = verifyAgentToken('fake-agent-token')

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(OAuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'server_error' })
  })

  // Value: protects=an agent keeps its sign-in when something in front of
  //   Supabase Auth answers with a page of its own; fails_when=a 2xx without
  //   JSON is told as "sign in"; why_new=the library handed such a body on as
  //   text, which names no user; seam=fetch replaced; no_claim=what an agent
  //   does with a 500
  test('reports a server error when a good answer of Supabase Auth is not JSON', async () => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })
    askAuth.mockResolvedValue(new Response('<html>Maintenance</html>'))

    // Act
    const attempt = verifyAgentToken('fake-agent-token')

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(OAuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'server_error' })
  })

  test('refuses an agent whose refusal is not JSON', async () => {
    // Arrange: the status decides, whatever the body is
    acceptToken({ client_id: CLIENT_ID })
    askAuth.mockResolvedValue(new Response('<html>', { status: 403 }))

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  test('reports a server error when the keys of Supabase Auth cannot be fetched', async () => {
    // Arrange
    getClaims.mockResolvedValue({
      data: null,
      error: new AuthRetryableFetchError('fetch failed', 0),
    })

    // Act
    const attempt = verifyAgentToken('fake-agent-token')

    // Assert
    await expect(attempt).rejects.toMatchObject({ code: 'server_error' })
    expect(askAuth).not.toHaveBeenCalled()
  })

  // Value: protects=every agent keeps working when Supabase Auth closes
  //   GET /user to agents, which it has announced; fails_when=the check goes
  //   back to getUser() or to another address; why_new=GET /user works today;
  //   seam=none; no_claim=that the endpoint answers so, which
  //   e2e/logged-in/agent-connection.spec.ts checks on the real Auth
  test('asks the endpoint Supabase Auth has for agents, with a time limit', async () => {
    // Arrange
    const timeLimit = vi.spyOn(AbortSignal, 'timeout')
    acceptToken({ client_id: CLIENT_ID })

    // Act
    await verifyAgentToken('fake-agent-token')

    // Assert
    expect(timeLimit).toHaveBeenCalledExactlyOnceWith(5_000)
    expect(askAuth).toHaveBeenCalledExactlyOnceWith(
      'http://auth.test/auth/v1/oauth/userinfo',
      {
        headers: {
          Authorization: 'Bearer fake-agent-token',
          apikey: 'fake-anon-key',
        },
        cache: 'no-store',
        signal: timeLimit.mock.results[0]?.value,
      },
    )
  })
})
