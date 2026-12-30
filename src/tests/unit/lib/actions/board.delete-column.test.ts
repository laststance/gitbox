/**
 * Unit Tests: deleteStatusList()
 *
 * A board keeps its last column: a card needs one to stand in, and a board
 * without any showed its loading skeleton for good (issue #169). Whether it is
 * the last one is decided by the database function `delete_status_list`, in
 * the transaction that deletes (issue #451): what that function does is
 * tested in e2e/logged-in/delete-column-data-access.spec.ts. Here it is a
 * stub, and the test is what the browser is told.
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

/** Signs a user in whose database answers the function like this. */
function answerWith(answer: {
  data: boolean | null
  error: { code: string; message: string } | null
}) {
  const rpc = vi.fn(async () => answer)
  vi.mocked(getCachedClaims).mockResolvedValue({
    supabase: { rpc },
    claims: { sub: 'user-1' },
  } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)
  return rpc
}

describe('deleteStatusList()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('deletes the column of the board it was asked for', async () => {
    // Arrange
    const rpc = answerWith({ data: true, error: null })

    // Act
    const result = await deleteStatusList('column-1', 'board-1')

    // Assert
    expect(result).toEqual({ success: true, data: undefined })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_status_list', {
      p_status_list_id: 'column-1',
      p_board_id: 'board-1',
    })
  })

  test('says that a board keeps its last column, and reports nothing', async () => {
    // Arrange
    answerWith({ data: false, error: null })

    // Act
    const result = await deleteStatusList('only', 'board-1')

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'A board keeps its last column.',
    })
    // Nothing went wrong, so Sentry hears nothing
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test('says that the board is gone when another tab deleted it, and reports nothing', async () => {
    // Arrange
    answerWith({
      data: null,
      error: { code: 'P0002', message: 'no board of the caller has this id' },
    })

    // Act
    const result = await deleteStatusList('column-1', 'board-1')

    // Assert
    expect(result).toEqual({ success: false, error: 'Board not found' })
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test('reports any other error, and does not show its text', async () => {
    // Arrange
    const failure = { code: '40P01', message: 'deadlock detected' }
    answerWith({ data: null, error: failure })

    // Act
    const result = await deleteStatusList('column-1', 'board-1')

    // Assert
    expect(result.success).toBe(false)
    expect(result).not.toMatchObject({ error: 'deadlock detected' })
    expect(Sentry.captureException).toHaveBeenCalledWith(
      failure,
      expect.anything(),
    )
  })
})
