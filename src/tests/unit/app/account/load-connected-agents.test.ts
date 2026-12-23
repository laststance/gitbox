/**
 * Unit Tests: loadConnectedAgents()
 *
 * The account page waits for this list together with the rest of the account.
 * A Supabase Auth in trouble must cost the page this one section, not the
 * profile, Sign Out and account deletion beside it.
 *
 * @see src/app/account/load-connected-agents.ts
 */

import {
  AuthApiError,
  type SupabaseClient,
  type OAuthGrant,
} from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { loadConnectedAgents } from '@/app/account/load-connected-agents'
import type { Database } from '@/lib/supabase/types'

const listGrants = vi.fn()
const supabase = {
  auth: { oauth: { listGrants } },
} as unknown as SupabaseClient<Database>

/** One grant as Supabase Auth lists it. */
function makeGrant(
  id: string,
  name: string,
  grantedAt: string,
): Partial<OAuthGrant> {
  return {
    client: { id, name, uri: '', logo_uri: '' },
    scopes: ['email'],
    granted_at: grantedAt,
  }
}

describe('loadConnectedAgents()', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('lists the agent allowed last first, also within one second', async () => {
    // Arrange: Auth leaves out a fraction of zero
    listGrants.mockResolvedValue({
      data: [
        makeGrant('client-1', 'Cursor', '2026-12-23T11:52:10Z'),
        makeGrant('client-2', 'Claude Code', '2026-12-23T11:52:10.779629Z'),
      ],
      error: null,
    })

    // Act
    const agents = await loadConnectedAgents(supabase)

    // Assert
    expect(agents).toEqual([
      {
        clientId: 'client-2',
        name: 'Claude Code',
        connectedAt: '2026-12-23T11:52:10.779629Z',
      },
      {
        clientId: 'client-1',
        name: 'Cursor',
        connectedAt: '2026-12-23T11:52:10Z',
      },
    ])
  })

  test('is an empty list when the project has no OAuth server', async () => {
    // Arrange
    listGrants.mockResolvedValue({
      data: null,
      error: new AuthApiError(
        'OAuth server is disabled',
        404,
        'feature_disabled',
      ),
    })

    // Act
    const agents = await loadConnectedAgents(supabase)

    // Assert
    expect(agents).toEqual([])
  })

  test('is no list when Supabase Auth refuses, throws or answers something else', async () => {
    // Arrange
    listGrants
      .mockResolvedValueOnce({
        data: null,
        error: new AuthApiError('Unexpected failure', 500, undefined),
      })
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({ data: [{ client: null }], error: null })

    // Act
    const refused = await loadConnectedAgents(supabase)
    const thrown = await loadConnectedAgents(supabase)
    const unknown = await loadConnectedAgents(supabase)

    // Assert
    expect(refused).toBeNull()
    expect(thrown).toBeNull()
    expect(unknown).toBeNull()
  })

  // Value: protects=the account page opens while Supabase Auth is silent;
  //   fails_when=the page waits for the list without an end; why_new=nothing
  //   else on the page asks Auth for a list; seam=none; no_claim=the page
  test('gives up after five seconds without an answer', async () => {
    // Arrange
    vi.useFakeTimers()
    listGrants.mockReturnValue(new Promise(() => {}))

    // Act
    const agents = loadConnectedAgents(supabase)
    await vi.advanceTimersByTimeAsync(5_000)

    // Assert
    await expect(agents).resolves.toBeNull()
  })
})
