/**
 * Unit Tests: Allow, Deny and Disconnect
 *
 * A signed-in browser can call these three with any argument. That Supabase
 * Auth acts on the answers is tested in
 * `e2e/logged-in/agent-connection.spec.ts`.
 *
 * @see src/lib/actions/agent-connections.ts
 */

import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  allowAgent,
  denyAgent,
  disconnectAgent,
} from '@/lib/actions/agent-connections'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/auth/get-cached-claims', () => ({ getCachedClaims: vi.fn() }))

const oauth = {
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
  revokeGrant: vi.fn(),
}
const AUTHORIZATION_ID = 'raudkjnpq6hkz2i65rfb7rlbgj3jhjbx'
const CLIENT_ID = '8ffec7f0-3d75-4153-b24a-7ef4d6bca987'

describe('the answer to an agent', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase: { auth: { oauth } },
      claims: { sub: 'user-1' },
    } as never)
  })

  test('Allow brings the address with the code for the agent', async () => {
    // Arrange
    oauth.approveAuthorization.mockResolvedValue({
      data: { redirect_url: 'http://localhost:3118/callback?code=1&state=2' },
      error: null,
    })

    // Act
    const result = await allowAgent(AUTHORIZATION_ID)

    // Assert
    expect(result).toEqual({
      success: true,
      data: { returnAddress: 'http://localhost:3118/callback?code=1&state=2' },
    })
    expect(oauth.denyAuthorization).not.toHaveBeenCalled()
  })

  test('Deny never approves', async () => {
    // Arrange
    oauth.denyAuthorization.mockResolvedValue({
      data: {
        redirect_url: 'http://localhost:3118/callback?error=access_denied',
      },
      error: null,
    })

    // Act
    const result = await denyAgent(AUTHORIZATION_ID)

    // Assert
    expect(result.success).toBe(true)
    expect(oauth.approveAuthorization).not.toHaveBeenCalled()
  })

  // Value: protects=the browser session of a user calls no other endpoint of
  //   Supabase Auth; fails_when=an id with a slash or a dot reaches the client
  //   library, which writes it into a path as it is; why_new=no id of a link
  //   went into such a path before; seam=none; no_claim=none beyond protects
  test.each(['../../logout?scope=global#', 'a/b', 'a.b', 'a?b', ''])(
    'an id that is no plain word (%j) goes nowhere',
    async (authorizationId) => {
      // Act
      const result = await allowAgent(authorizationId)

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'This request is no longer valid. Start again from your agent.',
      })
      expect(oauth.approveAuthorization).not.toHaveBeenCalled()
    },
  )

  test('an address that would run script is not handed to the browser', async () => {
    // Arrange
    oauth.approveAuthorization.mockResolvedValue({
      data: { redirect_url: 'javascript:alert(1)' },
      error: null,
    })

    // Act
    const result = await allowAgent(AUTHORIZATION_ID)

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
  })

  test.each([
    [
      'a request that was used',
      new AuthApiError('authorization not found', 404, undefined),
      'This request is no longer valid. Start again from your agent.',
    ],
    [
      'Supabase Auth that does not answer',
      new AuthRetryableFetchError('fetch failed', 0),
      'Could not reach the sign-in service. Try again.',
    ],
  ])('tells the user about %s', async (_what, error, sentence) => {
    // Arrange
    oauth.approveAuthorization.mockResolvedValue({ data: null, error })

    // Act
    const result = await allowAgent(AUTHORIZATION_ID)

    // Assert
    expect(result).toEqual({ success: false, error: sentence })
  })

  test('a visitor without a session cannot allow an agent', async () => {
    // Arrange
    vi.mocked(getCachedClaims).mockResolvedValue(null)

    // Act
    const result = await allowAgent(AUTHORIZATION_ID)

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Authentication required',
    })
    expect(oauth.approveAuthorization).not.toHaveBeenCalled()
  })
})

describe('Disconnect', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase: { auth: { oauth } },
      claims: { sub: 'user-1' },
    } as never)
  })

  test('ends the connection of that agent', async () => {
    // Arrange
    oauth.revokeGrant.mockResolvedValue({ data: {}, error: null })

    // Act
    const result = await disconnectAgent(CLIENT_ID)

    // Assert
    expect(result).toEqual({ success: true, data: null })
    expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: CLIENT_ID })
  })

  test('takes an agent that another tab has disconnected as disconnected', async () => {
    // Arrange
    oauth.revokeGrant.mockResolvedValue({
      data: null,
      error: new AuthApiError(
        'No active grant found for this client',
        404,
        'oauth_consent_not_found',
      ),
    })

    // Act
    const result = await disconnectAgent(CLIENT_ID)

    // Assert
    expect(result).toEqual({ success: true, data: null })
  })

  test('says when Supabase Auth did not answer, so the agent may still be connected', async () => {
    // Arrange
    oauth.revokeGrant.mockResolvedValue({
      data: null,
      error: new AuthRetryableFetchError('fetch failed', 0),
    })

    // Act
    const result = await disconnectAgent(CLIENT_ID)

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Could not reach the sign-in service. Try again.',
    })
  })
})
