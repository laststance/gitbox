/**
 * Unit Tests: the gate of /api/mcp
 *
 * What a caller is answered before a tool runs, and as whom the tools run.
 * The MCP SDK transport and tool dispatch are covered by
 * `e2e/logged-in/mcp-api.spec.ts`; here the handler is a stub, and the auth
 * wrapper of `mcp-handler` is real.
 *
 * @see src/app/api/mcp/route.ts
 */

import { OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { POST } from '@/app/api/mcp/route'
import { registerGitboxTools } from '@/lib/mcp/tools'

// Hoisted so the vi.mock factories (hoisted above the imports) can close
// over them, and each test can flip the env the gate reads at call time.
const { mockEnv, mcpHandlerSpy, verifyAgentTokenMock, getGitHubTokenSpy } =
  vi.hoisted(() => {
    const mockEnv: { GITBOX_MCP_GITHUB_TOKEN?: string } = {}
    return {
      mockEnv,
      mcpHandlerSpy: vi.fn(async () => new Response('{}', { status: 200 })),
      verifyAgentTokenMock: vi.fn(),
      getGitHubTokenSpy: vi.fn(),
    }
  })

vi.mock('@/lib/env', () => ({ env: mockEnv }))

vi.mock('mcp-handler', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // The initializer runs, so the context the tools are given shows
  createMcpHandler: vi.fn((initialize: (server: unknown) => void) => {
    initialize({})
    return mcpHandlerSpy
  }),
}))

vi.mock('@/lib/mcp/auth', () => ({ verifyAgentToken: verifyAgentTokenMock }))

vi.mock('@/lib/mcp/tools', () => ({ registerGitboxTools: vi.fn() }))

vi.mock('@/lib/mcp/v1-tools', () => ({ registerV1Tools: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))

// The cookie token must never be consulted on this route — the spy makes a
// call observable instead of silently returning a real token.
vi.mock('@/lib/github/github-api', () => ({
  getGitHubToken: getGitHubTokenSpy,
}))

/** A call of the MCP server as it arrives behind the platform's proxy. */
function mcpRequest(): Request {
  return new Request('http://10.0.0.1:3000/api/mcp', {
    method: 'POST',
    headers: {
      authorization: 'Bearer fake-agent-token',
      'x-forwarded-host': 'gitbox.example',
      'x-forwarded-proto': 'https',
    },
  })
}

describe('the gate of /api/mcp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.GITBOX_MCP_GITHUB_TOKEN = 'fake-github-pat'
    verifyAgentTokenMock.mockResolvedValue({
      token: 'fake-agent-token',
      clientId: 'agent-1',
      scopes: [],
      expiresAt: 1_983_812_996,
      extra: { userId: 'user-1' },
    })
  })

  // Value: protects=the tools run as the user of the token and of no other;
  //   fails_when=the context names another user, or is kept between requests;
  //   why_new=the owner came from the environment; seam=none; no_claim=that
  //   each tool filters by it (tools.test.ts, mcp-api.spec.ts)
  test('runs the tools as the user who let the calling agent connect', async () => {
    // Arrange: two agents of two users, one after the other
    await POST(mcpRequest())
    verifyAgentTokenMock.mockResolvedValue({
      token: 'fake-agent-token',
      clientId: 'agent-2',
      scopes: [],
      expiresAt: 1_983_812_996,
      extra: { userId: 'user-2' },
    })

    // Act
    const response = await POST(mcpRequest())

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const contexts = vi
      .mocked(registerGitboxTools)
      .mock.calls.map(([, { ownerId, clientId }]) => ({ ownerId, clientId }))
    expect(contexts).toEqual([
      { ownerId: 'user-1', clientId: 'agent-1' },
      { ownerId: 'user-2', clientId: 'agent-2' },
    ])
  })

  test('answers 401 with the address of the sign-in when the token is refused', async () => {
    // Arrange
    verifyAgentTokenMock.mockResolvedValue(undefined)

    // Act
    const response = await POST(mcpRequest())

    // Assert
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://gitbox.example/.well-known/oauth-protected-resource/api/mcp"',
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(mcpHandlerSpy).not.toHaveBeenCalled()
  })

  test('answers 500, and no invitation to sign in, when Supabase Auth is silent', async () => {
    // Arrange
    verifyAgentTokenMock.mockRejectedValue(
      new OAuthError(OAuthErrorCode.ServerError, 'Could not check the sign-in'),
    )

    // Act
    const response = await POST(mcpRequest())

    // Assert
    expect(response.status).toBe(500)
    expect(response.headers.get('www-authenticate')).toBeNull()
    expect(mcpHandlerSpy).not.toHaveBeenCalled()
  })

  // Value: protects=a deploy missing GITBOX_MCP_GITHUB_TOKEN never serves MCP
  //   and never drops verification onto the cookie token; fails_when=the
  //   endpoint runs without the PAT, or sends the caller to sign in first;
  //   why_new=was one of three variables; seam=none; no_claim=tool behavior
  test('answers 503 MCP_DISABLED before asking who is calling when GITBOX_MCP_GITHUB_TOKEN is unset', async () => {
    // Arrange
    mockEnv.GITBOX_MCP_GITHUB_TOKEN = undefined

    // Act
    const response = await POST(mcpRequest())

    // Assert
    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      ok: false,
      code: 'MCP_DISABLED',
      error:
        'The GitBox MCP endpoint is not configured (GITBOX_MCP_GITHUB_TOKEN is unset)',
    })
    expect(verifyAgentTokenMock).not.toHaveBeenCalled()
    expect(mcpHandlerSpy).not.toHaveBeenCalled()
    expect(getGitHubTokenSpy).not.toHaveBeenCalled()
  })
})
