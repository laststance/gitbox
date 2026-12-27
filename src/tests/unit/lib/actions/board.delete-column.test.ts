/**
 * Unit Tests: deleteStatusList()
 *
 * A board keeps its last column: a card needs one to stand in, and a board
 * without any showed its loading skeleton for good (issue #169). A column
 * that is left alone moves to the first cell, so that the next one is made
 * beside it.
 *
 * @see src/lib/actions/board.ts
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { deleteStatusList } from '@/lib/actions/board'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(),
}))

interface StoredColumn {
  id: string
  grid_row: number
  grid_col: number
}

/** A `statuslist` table that holds these columns, and what was written to it. */
function makeTable(columns: StoredColumn[], moveError: Error | null = null) {
  const deletedIds: string[] = []
  const moves: { id: string; values: unknown }[] = []
  const table = {
    select: () => ({ eq: async () => ({ data: columns, error: null }) }),
    delete: () => ({
      eq: async (_field: string, id: string) => {
        deletedIds.push(id)
        return { error: null }
      },
    }),
    update: (values: unknown) => ({
      eq: async (_field: string, id: string) => {
        moves.push({ id, values })
        return { error: moveError }
      },
    }),
  }
  vi.mocked(getCachedClaims).mockResolvedValue({
    supabase: { from: () => table },
    claims: { sub: 'user-1' },
  } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)
  return { deletedIds, moves }
}

describe('deleteStatusList()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('refuses the last column of a board and deletes nothing', async () => {
    // Arrange
    const { deletedIds } = makeTable([{ id: 'only', grid_row: 0, grid_col: 0 }])

    // Act
    const result = await deleteStatusList('only', 'board-1')

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'A board keeps its last column.',
    })
    expect(deletedIds).toEqual([])
    // Nothing went wrong, so Sentry hears nothing
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test('moves the column that is left alone to the first cell', async () => {
    // Arrange: the fifth column of the first row stays
    const { deletedIds, moves } = makeTable([
      { id: 'gone', grid_row: 0, grid_col: 0 },
      { id: 'left', grid_row: 0, grid_col: 4 },
    ])

    // Act
    const result = await deleteStatusList('gone', 'board-1')

    // Assert
    expect(result).toEqual({ success: true, data: undefined })
    expect(deletedIds).toEqual(['gone'])
    expect(moves).toEqual([
      { id: 'left', values: { order: 0, grid_row: 0, grid_col: 0 } },
    ])
  })

  test('leaves the columns where they are while two or more are left', async () => {
    // Arrange
    const { deletedIds, moves } = makeTable([
      { id: 'gone', grid_row: 0, grid_col: 0 },
      { id: 'second', grid_row: 0, grid_col: 1 },
      { id: 'third', grid_row: 1, grid_col: 2 },
    ])

    // Act
    const result = await deleteStatusList('gone', 'board-1')

    // Assert
    expect(result).toEqual({ success: true, data: undefined })
    expect(deletedIds).toEqual(['gone'])
    expect(moves).toEqual([])
  })

  test('says that the column is deleted when only the other one could not be moved', async () => {
    // Arrange
    const refused = new Error('no answer')
    makeTable(
      [
        { id: 'gone', grid_row: 0, grid_col: 0 },
        { id: 'left', grid_row: 2, grid_col: 1 },
      ],
      refused,
    )

    // Act
    const result = await deleteStatusList('gone', 'board-1')

    // Assert
    expect(result).toEqual({ success: true, data: undefined })
    expect(Sentry.captureException).toHaveBeenCalledWith(
      refused,
      expect.anything(),
    )
  })
})
