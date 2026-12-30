/**
 * Unit Tests: the picker's placements request
 *
 * The picker must load placements with a GET. A Server Action would wait
 * behind the catalog action, which is the other request the first open makes.
 *
 * @see src/lib/fetch-repo-placements.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  fetchRepoPlacements,
  fetchSavedRepositoryMemories,
  REPO_PLACEMENTS_PATH,
  SAVED_REPOSITORY_MEMORIES_PATH,
} from '@/lib/fetch-repo-placements'

describe('fetchRepoPlacements', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('loads placements with a GET beside the catalog Server Action', async () => {
    // Arrange
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { placements: [] } }),
    )

    // Act
    const result = await fetchRepoPlacements()

    // Assert: `fetch` sends a GET when no method is named
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(REPO_PLACEMENTS_PATH, {
      headers: { accept: 'application/json' },
    })
    expect(result).toEqual({
      success: true,
      data: { placements: [] },
    })
  })

  // Value: protects=the Saved marks are their own GET, so they are not queued behind the catalog action and do not ride in the placements response; fails_when=the picker asks the placements path for the marks; why_new=the marks left the placements response; seam=fetch replaced; no_claim=that the list does not wait (useRepoPlacements.test.tsx)
  test('loads saved marks with their own GET', async () => {
    // Arrange
    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: [
          {
            identifier: 'laststance/nsx',
            hasNote: true,
            linkCount: 0,
            hasComment: false,
          },
        ],
      }),
    )

    // Act
    const result = await fetchSavedRepositoryMemories()

    // Assert
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      SAVED_REPOSITORY_MEMORIES_PATH,
      { headers: { accept: 'application/json' } },
    )
    expect(result).toEqual({
      success: true,
      data: [
        {
          identifier: 'laststance/nsx',
          hasNote: true,
          linkCount: 0,
          hasComment: false,
        },
      ],
    })
  })

  // Value: protects=the picker gets the reason of a refused lookup; fails_when=a status outside 2xx is thrown away with its body; why_new=the statuses to accept were an option of a library, and are code now; seam=fetch replaced; no_claim=what the picker shows
  test.each([
    ['placements', fetchRepoPlacements],
    ['saved marks', fetchSavedRepositoryMemories],
  ])(
    'hands on a refusal of the %s that comes with a 401',
    async (_what, load) => {
      // Arrange
      fetchMock.mockResolvedValue(
        Response.json(
          { success: false, error: 'Authentication required' },
          { status: 401 },
        ),
      )

      // Act
      const result = await load()

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'Authentication required',
      })
    },
  )

  test('rejects a response that is not a placements result', async () => {
    // Arrange
    fetchMock.mockResolvedValue(
      new Response('<html>bad gateway</html>', { status: 502 }),
    )

    // Act
    const request = fetchRepoPlacements()

    // Assert
    await expect(request).rejects.toThrow(
      'Placements request failed with status 502',
    )
  })
})
