/**
 * Component Tests: the page of Repository Inbox before its list
 *
 * @see src/app/inbox/loading.tsx
 */

import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import Loading from '@/app/inbox/loading'
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit/config'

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

test('a user may save 60 changes a minute', () => {
  expect(RATE_LIMIT_CONFIG.repositoryPortfolio).toEqual({
    maxRequests: 60,
    windowMs: 60_000,
    description: 'repository stage',
  })
})
