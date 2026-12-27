/**
 * Unit Tests: saveRepositoryPortfolio
 *
 * A signed-in browser can call this endpoint with anything. It writes the
 * named fields for the named repositories of the caller, or nothing.
 *
 * @see src/lib/actions/repository-portfolio.ts
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import { saveRepositoryPortfolio } from '@/lib/actions/repository-portfolio'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'
import { checkRateLimit } from '@/lib/rate-limit/check'

const USER_ID = '00000000-0000-0000-0000-000000000001'

const { upsert } = vi.hoisted(() => ({
  upsert:
    vi.fn<
      (
        rows: object[],
        options: object,
      ) => Promise<{ error: { message: string; code: string } | null }>
    >(),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(async () => ({
    supabase: { from: () => ({ upsert }) },
    claims: { sub: '00000000-0000-0000-0000-000000000001' },
  })),
}))
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

/** Calls the action as a browser can: with arguments of any shape. */
const callWith = async (
  ids: unknown,
  change: unknown,
): ReturnType<typeof saveRepositoryPortfolio> =>
  saveRepositoryPortfolio(ids as number[], change as object)

describe('saveRepositoryPortfolio', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ now: Date.parse('2026-12-27T12:00:00Z') })
    upsert.mockResolvedValue({ error: null })
    return (): void => {
      vi.useRealTimers()
    }
  })

  test('writes one row for each repository, for the caller, with the named field only', async () => {
    // Act
    const result = await saveRepositoryPortfolio([7, 8], { stage: 'Active' })

    // Assert
    expect(upsert).toHaveBeenCalledExactlyOnceWith(
      [
        { user_id: USER_ID, github_repo_id: 7, stage: 'Active' },
        { user_id: USER_ID, github_repo_id: 8, stage: 'Active' },
      ],
      { onConflict: 'user_id,github_repo_id', defaultToNull: false },
    )
    expect(result).toEqual({
      success: true,
      data: {
        change: { stage: 'Active' },
        savedAt: Date.parse('2026-12-27T12:00:00Z'),
      },
    })
  })

  test('answers with the next action as it is stored, without the spaces around it', async () => {
    // Act
    const result = await saveRepositoryPortfolio([7], {
      nextAction: '  Publish the guide \n',
      priority: 'High',
    })

    // Assert
    expect(upsert.mock.calls[0]?.[0]).toEqual([
      {
        user_id: USER_ID,
        github_repo_id: 7,
        priority: 'High',
        next_action: 'Publish the guide',
      },
    ])
    expect(result).toMatchObject({
      data: { change: { nextAction: 'Publish the guide', priority: 'High' } },
    })
  })

  test('an empty next action is written: that clears it', async () => {
    // Act
    await saveRepositoryPortfolio([7], { nextAction: '' })

    // Assert
    expect(upsert.mock.calls[0]?.[0]).toEqual([
      { user_id: USER_ID, github_repo_id: 7, next_action: '' },
    ])
  })

  test('a repeated id counts once: two rows with one key would be refused', async () => {
    // Act
    await saveRepositoryPortfolio([7, 7, 8, 7], { stage: 'Done' })

    // Assert
    expect(upsert.mock.calls[0]?.[0]).toHaveLength(2)
  })

  test('5,000 repositories go in one call, 5,001 are refused', async () => {
    // Arrange
    const ids = Array.from({ length: 5001 }, (_, index) => index + 1)

    // Act
    const accepted = await saveRepositoryPortfolio(ids.slice(0, 5000), {
      stage: 'Archived',
    })
    const refused = await saveRepositoryPortfolio(ids, { stage: 'Archived' })

    // Assert
    expect(accepted.success).toBe(true)
    expect(refused).toEqual({
      success: false,
      error: 'Change 5,000 repositories at most at a time.',
    })
    expect(upsert).toHaveBeenCalledTimes(1)
  })

  test.each([[[]], [[0]], [[-1]], [[1.5]], [['7']], [[null]], ['7'], [null]])(
    'refuses %o as repositories and writes nothing',
    async (ids) => {
      // Act
      const result = await callWith(ids, { stage: 'Active' })

      // Assert
      expect(result.success).toBe(false)
      expect(upsert).not.toHaveBeenCalled()
    },
  )

  test.each([
    [{ stage: 'Lifecycle' }, 'Choose a stage from the list.'],
    [{ priority: 'Urgent' }, 'Choose a priority from the list.'],
    [
      { nextAction: 'x'.repeat(281) },
      'The next action must be 280 characters or less.',
    ],
    [{}, 'Nothing to save.'],
    [{ stage: undefined }, 'Nothing to save.'],
  ])('refuses the change %o in words for the user', async (change, error) => {
    // Act
    const result = await callWith([7], change)

    // Assert
    expect(result).toEqual({ success: false, error })
    expect(upsert).not.toHaveBeenCalled()
  })

  test('refuses a field that is not one of the three, the owner of the row included', async () => {
    // Act
    const result = await callWith([7], {
      stage: 'Active',
      user_id: '00000000-0000-0000-0000-000000000002',
    })

    // Assert
    expect(result.success).toBe(false)
    expect(upsert).not.toHaveBeenCalled()
  })

  test('has a limit of its own, and says when it is reached', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      allowed: false,
      error: 'Too many repository decision requests. Please try again later.',
    })

    // Act
    const result = await saveRepositoryPortfolio([7], { stage: 'Active' })

    // Assert
    expect(checkRateLimit).toHaveBeenCalledWith('repositoryPortfolio', USER_ID)
    expect(result).toEqual({
      success: false,
      error: 'Too many repository decision requests. Please try again later.',
    })
    expect(upsert).not.toHaveBeenCalled()
  })

  test('without a session nothing is written', async () => {
    // Arrange
    vi.mocked(getCachedClaims).mockResolvedValueOnce(null)

    // Assert
    await expect(
      saveRepositoryPortfolio([7], { stage: 'Active' }),
    ).resolves.toEqual({ success: false, error: 'Authentication required' })
    expect(upsert).not.toHaveBeenCalled()
  })

  test('a failure of the database does not reach the user in its own words', async () => {
    // Arrange
    upsert.mockResolvedValueOnce({
      error: {
        code: '42P01',
        message: 'relation "repository_portfolio" does not exist',
      },
    })

    // Assert
    await expect(
      saveRepositoryPortfolio([7], { stage: 'Active' }),
    ).resolves.toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
  })

  test('an answer that got lost is told apart from a refusal: the change may be stored', async () => {
    // Arrange
    upsert.mockResolvedValueOnce({
      error: { code: '', message: 'TypeError: fetch failed' },
    })

    // Assert
    await expect(
      saveRepositoryPortfolio([7], { stage: 'Active' }),
    ).resolves.toEqual({
      success: false,
      error: 'Could not confirm that the change was saved.',
      errorCode: 'PORTFOLIO_SAVE_UNCONFIRMED',
    })
  })
})
