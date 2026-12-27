/**
 * Unit Tests: a page whose boards could not be read does not say there are none
 *
 * `/boards` said "No boards yet" and `/boards/favorites` "No favorite boards
 * yet" when the database refused the read (#417). Both throw now, and Next.js
 * shows `error.tsx`. The account page stays, without the numbers.
 *
 * @see src/app/boards/page.tsx
 * @see src/app/boards/favorites/page.tsx
 * @see src/app/account/page.tsx
 */

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import AccountPage from '@/app/account/page'
import FavoritesPage from '@/app/boards/favorites/page'
import BoardsPage from '@/app/boards/page'
import { requireClaims } from '@/lib/auth/require-claims'
import { requireUser } from '@/lib/auth/require-user'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/auth/require-claims', () => ({ requireClaims: vi.fn() }))
vi.mock('@/lib/auth/require-user', () => ({ requireUser: vi.fn() }))
vi.mock('@/app/boards/load-board-summaries', () => ({
  loadBoardSummaries: vi.fn(async () => ({})),
}))
vi.mock('@/app/account/load-connected-agents', () => ({
  loadConnectedAgents: vi.fn(async () => []),
}))
vi.mock('@/lib/actions/auth', () => ({
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
}))

/** What PostgREST answers to every read. */
type Answer = { data: unknown; error: { message: string } | null; count: null }

const REFUSED: Answer = {
  data: null,
  error: { message: 'permission denied for table board' },
  count: null,
}
const EMPTY: Answer = { data: [], error: null, count: null }

/** Signs a user in whose database gives one answer to everything. */
function signIn(answer: Answer): void {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    maybeSingle: async () => ({ ...answer, data: null }),
    then: (resolve: (value: Answer) => void): void => resolve(answer),
  }
  const supabase = { from: () => query }
  vi.mocked(requireClaims).mockResolvedValue({
    supabase,
    claims: { sub: 'user-1' },
  } as never)
  vi.mocked(requireUser).mockResolvedValue({
    supabase,
    user: {
      id: 'user-1',
      user_metadata: { user_name: 'octocat' },
      created_at: '2026-01-15T00:00:00.000Z',
    },
  } as never)
}

describe('when the database refuses the read', () => {
  beforeEach(() => {
    signIn(REFUSED)
  })

  test('the boards page ends on its error page', async () => {
    await expect(BoardsPage()).rejects.toThrow('The boards could not be read')
  })

  test('the favorites page ends on its error page', async () => {
    await expect(FavoritesPage()).rejects.toThrow(
      'The favorite boards could not be read',
    )
  })

  test('the account page says that its numbers are missing, and keeps the rest', async () => {
    // Act
    render(await AccountPage())

    // Assert
    expect(screen.getByTestId('account-stat-boards')).toHaveTextContent(
      '–Boards',
    )
    expect(screen.getByTestId('account-stat-cards')).toHaveTextContent(
      '–Repository Cards',
    )
    expect(
      screen.getByText(
        'Could not load the numbers. Reload the page to try again.',
      ),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Delete Account' })).toBeVisible()
  })
})

describe('when the user has no boards', () => {
  test('the favorites page still says so', async () => {
    // Arrange
    signIn(EMPTY)

    // Act
    render(await FavoritesPage())

    // Assert
    expect(
      screen.getByRole('heading', { name: 'No favorite boards yet' }),
    ).toBeVisible()
  })
})
