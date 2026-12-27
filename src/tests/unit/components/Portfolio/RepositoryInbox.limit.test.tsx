/**
 * Component Tests: how many repositories one selection may hold
 *
 * One save takes 5,000 repositories. This file sets the limit to 3, so that
 * the page is small; the number itself is checked in
 * src/tests/unit/lib/actions/repository-portfolio.test.ts.
 *
 * @see src/components/Portfolio/RepositoryInbox.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { expect, test, vi } from 'vitest'

import { RepositoryInbox } from '@/components/Portfolio/RepositoryInbox'
import type * as Model from '@/lib/portfolio/model'
import portfolioReducer from '@/lib/redux/slices/portfolioSlice'
import { buildRepository } from '@/tests/unit/portfolio-repository'

vi.mock('@/lib/portfolio/model', async (importOriginal) => ({
  ...(await importOriginal<typeof Model>()),
  MAX_REPOSITORIES_PER_SAVE: 3,
}))
vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio: vi.fn(),
}))

test('"Select all" stops at the limit and says so, and a single row does not go beyond it', async () => {
  // Arrange: the fourth is the one that was pushed to first
  const user = userEvent.setup()
  const repositories = [1, 2, 3, 4].map((id) =>
    buildRepository({
      id,
      name: `repo-${id}`,
      lastPush: { at: `2026-12-2${9 - id}T00:00:00Z`, hoursAgo: id * 24 },
    }),
  )
  render(
    <Provider
      store={configureStore({ reducer: { portfolio: portfolioReducer } })}
    >
      <RepositoryInbox
        portfolio={{
          repositories,
          openWorkById: new Promise(() => undefined),
          defaultBranchById: new Promise(() => undefined),
          loadedAt: 0,
        }}
      />
    </Provider>,
  )

  // Act
  await user.click(
    screen.getByRole('checkbox', { name: 'Select all matching repositories' }),
  )
  await user.click(
    screen.getByRole('checkbox', { name: 'Select laststance/repo-4' }),
  )

  // Assert
  expect(screen.getByText('3 selected, the first of 4')).toBeVisible()
  expect(
    screen.getByRole('checkbox', { name: 'Select laststance/repo-4' }),
  ).not.toBeChecked()
  expect(
    screen.getByRole('checkbox', { name: 'Select all matching repositories' }),
  ).toBeChecked()
})
