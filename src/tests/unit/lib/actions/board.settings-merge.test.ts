/**
 * Unit Tests: what the two actions that write board.settings send
 *
 * updateBoardSettingsAction (Cards tab) and toggleBoardSubtitleVisibility
 * (subtitle switch) hand their own settings to `merge_board_settings` and read
 * nothing first. A copy read before the write is what put an older setting
 * back (issue #371). That the database merges is shown in
 * e2e/logged-in/board-settings-data-access.spec.ts.
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  toggleBoardSubtitleVisibility,
  updateBoardSettingsAction,
} from '@/lib/actions/board'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'
import { createClient } from '@/lib/supabase/server'

const BOARD_ID = '550e8400-e29b-41d4-a716-446655440000'

const readTable = vi.fn()
const callDatabaseFunction = vi.fn()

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

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}))

/**
 * The form of the Cards tab, as the dialog sends it.
 * @param settings - The settings that differ from the saved ones.
 */
function createSettingsForm(settings: unknown): FormData {
  const formData = new FormData()
  formData.set('boardId', BOARD_ID)
  formData.set('settings', JSON.stringify(settings))
  return formData
}

describe('saving a part of the board settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const supabase = { from: readTable, rpc: callDatabaseFunction }
    vi.mocked(createClient).mockResolvedValue(
      supabase as unknown as Awaited<ReturnType<typeof createClient>>,
    )
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase,
      claims: { sub: 'user-1' },
    } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)
  })

  test('the Cards tab writes its change only and answers with all stored settings', async () => {
    // Arrange: another tab turned the description off before
    callDatabaseFunction.mockResolvedValue({
      data: {
        showSubtitle: false,
        cardDisplay: {
          showGitHubDescription: false,
          commentText: { fontWeight: 'medium' },
        },
      },
      error: null,
    })

    // Act
    const result = await updateBoardSettingsAction(
      {},
      createSettingsForm({
        cardDisplay: { commentText: { fontWeight: 'medium' } },
      }),
    )

    // Assert
    expect(callDatabaseFunction.mock.calls).toEqual([
      [
        'merge_board_settings',
        {
          p_board_id: '550e8400-e29b-41d4-a716-446655440000',
          p_patch: { cardDisplay: { commentText: { fontWeight: 'medium' } } },
        },
      ],
    ])
    expect(readTable).not.toHaveBeenCalled()
    expect(result).toEqual({
      success: true,
      settings: {
        showSubtitle: false,
        cardDisplay: {
          showGitHubDescription: false,
          showComment: true,
          commentText: { fontSize: 'sm', fontWeight: 'medium' },
        },
      },
    })
  })

  test('the subtitle switch writes the subtitle only', async () => {
    // Arrange
    callDatabaseFunction.mockResolvedValue({
      data: { showSubtitle: false },
      error: null,
    })

    // Act
    const result = await toggleBoardSubtitleVisibility(BOARD_ID, false)

    // Assert
    expect(callDatabaseFunction.mock.calls).toEqual([
      [
        'merge_board_settings',
        {
          p_board_id: '550e8400-e29b-41d4-a716-446655440000',
          p_patch: { showSubtitle: false },
        },
      ],
    ])
    expect(readTable).not.toHaveBeenCalled()
    expect(result).toEqual({ success: true, data: { showSubtitle: false } })
  })

  test('a board the database did not change is a failed save in both places', async () => {
    // Arrange: deleted in another tab, or another user's
    callDatabaseFunction.mockResolvedValue({
      data: null,
      error: { code: 'P0002', message: 'no board of the caller has this id' },
    })

    // Act
    const saved = await updateBoardSettingsAction(
      {},
      createSettingsForm({ cardDisplay: { showComment: false } }),
    )
    const switched = await toggleBoardSubtitleVisibility(BOARD_ID, true)

    // Assert
    expect(saved).toEqual({ error: 'Failed to update board settings' })
    expect(switched).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(Sentry.captureException).toHaveBeenCalled()
  })

  test('a value the schema does not know never reaches the database', async () => {
    // Act
    const result = await updateBoardSettingsAction(
      {},
      createSettingsForm({ cardDisplay: { commentText: { fontSize: 'xl' } } }),
    )

    // Assert
    expect(result.success).toBeUndefined()
    expect(callDatabaseFunction).not.toHaveBeenCalled()
  })
})
