/**
 * Unit Tests: "Try again" on the error pages asks the server
 *
 * Next.js passes two functions to an `error.tsx`. `reset` draws the answer
 * that failed once more, so after a short failure of the database the page
 * showed the same error until it was reloaded (#382). `retry` fetches the
 * page again.
 *
 * @see src/components/RouteErrorFallback.tsx
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import AccountError from '@/app/account/error'
import BoardError from '@/app/board/[id]/error'
import BoardsError from '@/app/boards/error'
import FavoritesError from '@/app/boards/favorites/error'
import CockpitError from '@/app/cockpit/error'
import RootError from '@/app/error'
import FocusError from '@/app/focus/error'
import InboxError from '@/app/inbox/error'
import SettingsError from '@/app/settings/error'
import VigilError from '@/app/vigil/error'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

test.each([
  ['any other page', RootError, 'Something went wrong'],
  ['the boards', BoardsError, 'Failed to load boards'],
  ['the favorites', FavoritesError, 'Failed to load favorite boards'],
  ['a board', BoardError, 'Failed to load board'],
  ['the account page', AccountError, 'Failed to load account'],
  ['Settings', SettingsError, 'Failed to load settings'],
  ['Repository Inbox', InboxError, 'Failed to load your repositories'],
  ['Focus Board', FocusError, 'Failed to load your repositories'],
  ['Project Cockpit', CockpitError, 'Failed to load your repositories'],
  ['Vigil', VigilError, 'Failed to load your repositories'],
])(
  '"Try again" on the error page of %s asks the server again',
  async (_page, ErrorPage, title) => {
    // Arrange: what Next.js passes
    const nextProps = {
      error: new Error('The database did not answer'),
      retry: vi.fn(),
      reset: vi.fn(),
    }
    render(<ErrorPage {...nextProps} />)
    expect(screen.getByRole('heading', { name: title })).toBeVisible()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    // Assert
    expect(nextProps.retry).toHaveBeenCalledOnce()
    expect(nextProps.reset).not.toHaveBeenCalled()
  },
)
