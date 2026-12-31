/**
 * Unit Tests: PortfolioUnavailable
 *
 * What the server draws for a page without repositories: a renewal of the
 * GitHub token, the question to sign in when a renewal has just been tried,
 * or that there were too many requests.
 *
 * @see src/components/Portfolio/PortfolioUnavailable.tsx
 */

import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'

const harness = vi.hoisted(() => ({
  cookieNames: new Set<string>(),
  refreshGitHubTokenOfPage: vi.fn(),
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    has: (name: string) => harness.cookieNames.has(name),
  }),
}))
vi.mock('@/lib/utils/handle-github-token-missing', () => ({
  refreshGitHubTokenOfPage: harness.refreshGitHubTokenOfPage,
}))

beforeEach(() => {
  harness.cookieNames.clear()
  harness.refreshGitHubTokenOfPage.mockReset()
})

test('without a token GitHub accepts the page gets a new one and asks nobody to sign in', async () => {
  // Act
  render(
    await PortfolioUnavailable.type({
      title: 'Vigil',
      route: '/vigil',
      load: { status: 'sign-in-needed' },
    }),
  )

  // Assert
  expect(screen.getByRole('heading', { name: 'Vigil' })).toBeVisible()
  await waitFor(() =>
    expect(harness.refreshGitHubTokenOfPage).toHaveBeenCalledTimes(1),
  )
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
})

test('when a new token has just been asked for, the page stays and offers to sign in', async () => {
  // Arrange
  harness.cookieNames.add('gh_refresh_count')

  // Act
  render(
    await PortfolioUnavailable.type({
      title: 'Vigil',
      route: '/vigil',
      load: { status: 'sign-in-needed' },
    }),
  )

  // Assert
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/login?next=/vigil',
  )
  expect(harness.refreshGitHubTokenOfPage).not.toHaveBeenCalled()
})

test('too many requests are told as such, and do not start a sign-in', async () => {
  // Act
  render(
    await PortfolioUnavailable.type({
      title: 'Vigil',
      route: '/vigil',
      load: {
        status: 'too-many-requests',
        message: 'Too many GitHub requests. Please try again later.',
      },
    }),
  )

  // Assert
  expect(
    screen.getByText('Too many GitHub requests. Please try again later.'),
  ).toBeVisible()
  expect(harness.refreshGitHubTokenOfPage).not.toHaveBeenCalled()
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
})
