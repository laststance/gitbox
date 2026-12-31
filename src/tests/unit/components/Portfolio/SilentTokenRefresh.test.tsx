/**
 * Unit Tests: SilentTokenRefresh
 *
 * A page without a GitHub token that works leaves for the refresh route by
 * itself. That the server draws it, and only once in ten minutes, is
 * e2e/logged-in/silent-token-refresh-of-a-page.spec.ts.
 *
 * @see src/components/Portfolio/SilentTokenRefresh.tsx
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { SilentTokenRefresh } from '@/components/Portfolio/SilentTokenRefresh'
import { settleSave } from '@/lib/utils/open-saves'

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

test('the sign-in with GitHub takes the place of the page in the history, and leads back to its whole address', async () => {
  // Act
  render(<SilentTokenRefresh />)

  // Assert
  await waitFor(() =>
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      '/api/auth/github/refresh?next=%2Finbox%3Fview%3Dall%26q%3Dgit',
    ),
  )
  expect(screen.getByRole('status')).toHaveTextContent(
    'Renewing access to your GitHub account…',
  )
})

test('a tab in the background leaves the sign-in to the one in sight, and loads its page again when it is looked at', async () => {
  // Arrange
  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden')

  // Act
  await act(async () => render(<SilentTokenRefresh />))

  // Assert
  expect(replace).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()

  // Act
  visibility.mockReturnValue('visible')
  fireEvent(document, new Event('visibilitychange'))

  // Assert: the other tab may have the token by now
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  expect(replace).not.toHaveBeenCalled()
})

test('a stage that is on its way is saved before the page leaves for GitHub', async () => {
  // Arrange
  const { promise: answer, resolve: store } = Promise.withResolvers<void>()
  void settleSave(answer)

  // Act and assert
  await act(async () => render(<SilentTokenRefresh />))
  expect(replace).not.toHaveBeenCalled()

  store()
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1))
})

test('a user who opened another page meanwhile is not taken to GitHub', async () => {
  // Arrange
  const { promise: answer, resolve: store } = Promise.withResolvers<void>()
  const save = settleSave(answer)
  const { unmount } = render(<SilentTokenRefresh />)

  // Act
  unmount()
  await act(async () => {
    store()
    await save
  })

  // Assert
  expect(replace).not.toHaveBeenCalled()
})

test('a tab that is left while a stage is saved does not go to GitHub from the background', async () => {
  // Arrange
  const { promise: answer, resolve: store } = Promise.withResolvers<void>()
  const save = settleSave(answer)
  await act(async () => render(<SilentTokenRefresh />))

  // Act
  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden')
  await act(async () => {
    store()
    await save
  })

  // Assert
  expect(replace).not.toHaveBeenCalled()

  // Act
  visibility.mockReturnValue('visible')
  fireEvent(document, new Event('visibilitychange'))

  // Assert
  expect(reload).toHaveBeenCalledTimes(1)
  expect(replace).not.toHaveBeenCalled()
})
