/**
 * Unit Tests: SilentTokenRefresh
 *
 * A page without a GitHub token that works leaves for the refresh route by
 * itself. That the server draws it, and only once in ten minutes, is
 * e2e/logged-in/silent-token-refresh-of-a-page.spec.ts.
 *
 * @see src/components/Portfolio/SilentTokenRefresh.tsx
 */

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { SilentTokenRefresh } from '@/components/Portfolio/SilentTokenRefresh'

const originalLocation = window.location
const replace = vi.fn()
const reload = vi.fn()

beforeEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { pathname: '/inbox', search: '?view=all&q=git', replace, reload },
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  replace.mockReset()
  reload.mockReset()
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: originalLocation,
  })
})

test('the sign-in with GitHub takes the place of the page in the history, and leads back to its whole address', () => {
  // Act
  render(<SilentTokenRefresh />)

  // Assert
  expect(replace).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/github/refresh?next=%2Finbox%3Fview%3Dall%26q%3Dgit',
  )
  expect(screen.getByRole('status')).toHaveTextContent(
    'Renewing access to your GitHub account…',
  )
})

test('a tab in the background leaves the sign-in to the one in sight, and loads its page again when it is looked at', () => {
  // Arrange
  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden')

  // Act
  render(<SilentTokenRefresh />)

  // Assert
  expect(replace).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()

  // Act
  visibility.mockReturnValue('visible')
  fireEvent(document, new Event('visibilitychange'))

  // Assert: the other tab may have the token by now
  expect(reload).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
})
