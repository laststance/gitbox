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
  AuthApiError,
  AuthInvalidJwtError,
  AuthRetryableFetchError,
} from '@supabase/supabase-js'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { verifyAgentToken } from '@/lib/mcp/auth'

const { getClaims, getUser } = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getUser: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createAgentAuthClient: () => ({ auth: { getClaims, getUser } }),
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
  getUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null })
}

describe('verifyAgentToken()', () => {
  beforeEach(() => {
    vi.resetAllMocks()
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
    expect(getUser).not.toHaveBeenCalled()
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
    getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthApiError(
        'Session from session_id claim in JWT does not exist',
        403,
        'session_not_found',
      ),
    })

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  test('refuses a token when its two checks name two users', async () => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })
    getUser.mockResolvedValue({
      data: { user: { id: '00000000-0000-0000-0000-000000000002' } },
      error: null,
    })

    // Act
    const agent = await verifyAgentToken('fake-agent-token')

    // Assert
    expect(agent).toBeUndefined()
  })

  // Value: protects=an outage of Supabase Auth does not sign every agent out;
  //   fails_when=no answer is told as "sign in"; why_new=the shared token
  //   asked nobody; seam=none; no_claim=what an agent does with a 500
  test.each([
    ['is down', new AuthRetryableFetchError('Bad gateway', 502)],
    ['does not answer', new AuthRetryableFetchError('fetch failed', 0)],
    ['breaks', new AuthApiError('Unexpected failure', 500, undefined)],
    [
      'is over its limit',
      new AuthApiError('Too many requests', 429, undefined),
    ],
  ])('reports a server error when Supabase Auth %s', async (_what, error) => {
    // Arrange
    acceptToken({ client_id: CLIENT_ID })
    getUser.mockResolvedValue({ data: { user: null }, error })

    // Act
    const attempt = verifyAgentToken('fake-agent-token')

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(OAuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'server_error' })
  })
})
