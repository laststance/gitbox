/**
 * Component Tests: the page of Repository Inbox before and without its list
 *
 * @see src/app/inbox/loading.tsx
 * @see src/app/inbox/error.tsx
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import InboxError from '@/app/inbox/error'
import Loading from '@/app/inbox/loading'
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit/config'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

test('while GitHub is asked, the title and the shape of the rows are there', () => {
  // Act
  render(<Loading />)

  // Assert
  expect(
    screen.getByRole('heading', { level: 1, name: 'Repository Inbox' }),
  ).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading your repositories…',
  )
  expect(screen.getAllByRole('listitem', { hidden: true })).toHaveLength(8)
})

test('"Try again" asks the server again', async () => {
  // Arrange
  const retry = vi.fn()
  render(
    <InboxError error={new Error('GitHub did not answer')} retry={retry} />,
  )

  // Act
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  // Assert
  expect(screen.getByText('Failed to load your repositories')).toBeVisible()
  expect(retry).toHaveBeenCalledOnce()
})

test('a user may save 60 changes a minute', () => {
  expect(RATE_LIMIT_CONFIG.repositoryPortfolio).toEqual({
    maxRequests: 60,
    windowMs: 60_000,
    description: 'repository stage',
  })
})
