/**
 * Unit Tests: the board refetch that must not wait behind a write
 *
 * A Server Action would stand in Next.js's queue behind a write that has no
 * answer. This GET does not.
 *
 * @see src/lib/fetch-board-bundle.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { boardBundlePath, fetchBoardBundle } from '@/lib/fetch-board-bundle'

const bundle = {
  board: { id: 'board-1' },
  statusLists: [{ id: 'status-1' }],
  repoCards: [{ id: 'card-1' }],
  comments: {},
  v1Plans: {},
}

describe('fetchBoardBundle', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('loads the board with a GET that does not wait behind a Server Action', async () => {
    // Arrange
    const timeLimit = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValue(Response.json({ bundle }))

    // Act
    const result = await fetchBoardBundle('board 1')

    // Assert: `fetch` sends a GET when no method is named
    expect(timeLimit).toHaveBeenCalledExactlyOnceWith(15_000)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      boardBundlePath('board 1'),
      {
        headers: { accept: 'application/json' },
        signal: timeLimit.mock.results[0]?.value,
      },
    )
    expect(boardBundlePath('board 1')).toBe('/api/boards/board%201')
    expect(result).toEqual(bundle)
  })

  test('returns null when the board cannot be shown', async () => {
    // Arrange
    fetchMock.mockResolvedValue(
      Response.json({ bundle: null }, { status: 404 }),
    )

    // Act
    const result = await fetchBoardBundle('board-1')

    // Assert
    expect(result).toBeNull()
  })

  test('throws when the answer is not the route JSON', async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response('<html>', { status: 500 }))

    // Act
    const result = fetchBoardBundle('board-1')

    // Assert
    await expect(result).rejects.toThrow('Board request failed with status 500')
  })

  // Value: protects=an outage is not taken for a board that is gone; fails_when=the status is not checked, because `fetch` does not throw for a 500; why_new=the statuses to accept were an option of a library, and are code now; seam=fetch replaced; no_claim=what the page does with the error
  test('throws for a 500 whose body looks like a board that is gone', async () => {
    // Arrange
    fetchMock.mockResolvedValue(
      Response.json({ bundle: null }, { status: 500 }),
    )

    // Act
    const result = fetchBoardBundle('board-1')

    // Assert
    await expect(result).rejects.toThrow('Board request failed with status 500')
  })
})
