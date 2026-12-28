/**
 * Unit Tests: the limit of the star and of the Cards tab of Board Settings
 *
 * toggleBoardFavorite and updateBoardSettingsAction wrote without a limit
 * (issue #445). They count with the other changes of a board now, 20 a minute.
 * `checkRateLimit` lets everything through in tests, so its answer is set here.
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  toggleBoardFavorite,
  updateBoardSettingsAction,
} from '@/lib/actions/board'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'
import { checkRateLimit } from '@/lib/rate-limit/check'

const BOARD_ID = '550e8400-e29b-41d4-a716-446655440000'

const readBoard = vi.fn()
const writeStar = vi.fn()
const callDatabaseFunction = vi.fn()

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(),
}))

vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(),
}))

/** The form of the Cards tab with the comment switched off. */
function createSettingsForm(): FormData {
  const formData = new FormData()
  formData.set('boardId', BOARD_ID)
  formData.set(
    'settings',
    JSON.stringify({ cardDisplay: { showComment: false } }),
  )
  return formData
}

describe('the limit of the star and of the card display settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(checkRateLimit).mockReturnValue({ allowed: true })
    const supabase = {
      from: () => ({
        select: () => ({ eq: () => ({ eq: () => ({ single: readBoard }) }) }),
        update: (values: unknown) => ({
          eq: async (_column: string, id: string) => writeStar(values, id),
        }),
      }),
      rpc: callDatabaseFunction,
    }
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase,
      claims: { sub: 'user-1' },
    } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)
  })

  test('a star pressed too often is refused with the reason, and nothing is written', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValue({
      allowed: false,
      error: 'Too many board operation requests. Please try again later.',
    })

    // Act
    const result = await toggleBoardFavorite(BOARD_ID)

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Too many board operation requests. Please try again later.',
    })
    expect(readBoard).not.toHaveBeenCalled()
    expect(writeStar).not.toHaveBeenCalled()
  })

  test('card display settings saved too often are refused with the reason, and nothing is written', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValue({
      allowed: false,
      error: 'Too many board operation requests. Please try again later.',
    })

    // Act
    const result = await updateBoardSettingsAction({}, createSettingsForm())

    // Assert
    expect(result).toEqual({
      error: 'Too many board operation requests. Please try again later.',
    })
    expect(callDatabaseFunction).not.toHaveBeenCalled()
  })

  test('both count with the other changes of a board of the same user', async () => {
    // Arrange
    readBoard.mockResolvedValue({ data: { is_favorite: false }, error: null })
    writeStar.mockResolvedValue({ error: null })
    callDatabaseFunction.mockResolvedValue({ data: {}, error: null })

    // Act
    await toggleBoardFavorite(BOARD_ID)
    await updateBoardSettingsAction({}, createSettingsForm())

    // Assert
    expect(vi.mocked(checkRateLimit).mock.calls).toEqual([
      ['boardCrud', 'user-1'],
      ['boardCrud', 'user-1'],
    ])
  })

  test('a press under the limit turns the star of the board on', async () => {
    // Arrange
    readBoard.mockResolvedValue({ data: { is_favorite: false }, error: null })
    writeStar.mockResolvedValue({ error: null })

    // Act
    const result = await toggleBoardFavorite(BOARD_ID)

    // Assert
    expect(result).toEqual({ success: true, isFavorite: true })
    expect(writeStar).toHaveBeenCalledWith({ is_favorite: true }, BOARD_ID)
  })

  test('the star of a board that is gone says that the board was not found', async () => {
    // Arrange: deleted in another tab
    readBoard.mockResolvedValue({ data: null, error: { code: 'PGRST116' } })

    // Act
    const result = await toggleBoardFavorite(BOARD_ID)

    // Assert
    expect(result).toEqual({ success: false, error: 'Board not found' })
    expect(writeStar).not.toHaveBeenCalled()
  })

  test('a star the database refused says that it was not updated', async () => {
    // Arrange
    readBoard.mockResolvedValue({ data: { is_favorite: true }, error: null })
    writeStar.mockResolvedValue({ error: { code: '42501' } })

    // Act
    const result = await toggleBoardFavorite(BOARD_ID)

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Failed to update favorite',
    })
  })

  test('without a session neither writes, and both ask to sign in', async () => {
    // Arrange
    vi.mocked(getCachedClaims).mockResolvedValue(null)

    // Act
    const starred = await toggleBoardFavorite(BOARD_ID)
    const saved = await updateBoardSettingsAction({}, createSettingsForm())

    // Assert
    expect(starred).toEqual({
      success: false,
      error: 'Authentication required',
    })
    expect(saved).toEqual({ error: 'Authentication required' })
    expect(callDatabaseFunction).not.toHaveBeenCalled()
  })
})
