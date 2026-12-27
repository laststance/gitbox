/**
 * Unit Tests: useAddressParams
 *
 * The parameters of the address are the state of the page. A key shows at
 * once and is written after a pause, and an address that came from elsewhere
 * (Back, a link to the same page) is taken over.
 *
 * @see src/components/Portfolio/useAddressParams.ts
 */

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { useAddressParams } from '@/components/Portfolio/useAddressParams'

/** What the router says the address is. A test moves it as Next.js does. */
let routerQuery = ''
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(routerQuery),
}))

function renderAt(query: string) {
  routerQuery = query
  window.history.replaceState(null, '', `/inbox?${query}`)
  return renderHook(() => useAddressParams())
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

test('a choice is written at once, and an empty value leaves the address', () => {
  // Arrange
  const { result } = renderAt('view=all&q=react')

  // Act
  act(() => result.current[1]({ q: '', sort: 'name' }))
  act(() => vi.advanceTimersByTime(0))

  // Assert
  expect(result.current[0].get('sort')).toBe('name')
  expect(window.location.search).toBe('?view=all&sort=name')
})

test('a typed search shows at once and is written after a pause of 300 ms', () => {
  // Arrange
  const { result } = renderAt('')
  const type = (text: string): void =>
    act(() => result.current[1]({ q: text }, { isTyping: true }))

  // Act
  type('r')
  act(() => vi.advanceTimersByTime(299))
  type('re')
  act(() => vi.advanceTimersByTime(299))
  const addressWhileTyping = window.location.search
  const textWhileTyping = result.current[0].get('q')
  act(() => vi.advanceTimersByTime(1))

  // Assert
  expect(textWhileTyping).toBe('re')
  expect(addressWhileTyping).toBe('')
  expect(window.location.search).toBe('?q=re')
})

test('the answer of the router to an earlier key does not take back a later one', () => {
  // Arrange
  const { result, rerender } = renderAt('')
  act(() => result.current[1]({ q: 'r' }, { isTyping: true }))
  act(() => vi.advanceTimersByTime(300))
  act(() => result.current[1]({ q: 're' }, { isTyping: true }))

  // Act
  routerQuery = 'q=r'
  rerender()

  // Assert
  expect(result.current[0].get('q')).toBe('re')
})

test('an address that came from elsewhere is shown, also one the page wrote before', () => {
  // Arrange
  const { result, rerender } = renderAt('')
  const moveTo = (query: string): void => {
    routerQuery = query
    window.history.replaceState(null, '', `/inbox?${query}`)
    rerender()
  }
  act(() => result.current[1]({ view: 'all' }))
  act(() => vi.advanceTimersByTime(0))
  moveTo('view=all')

  // Act
  moveTo('')
  const viewAfterLink = result.current[0].get('view')
  moveTo('view=all')
  const viewAfterBack = result.current[0].get('view')

  // Assert
  expect(viewAfterLink).toBeNull()
  expect(viewAfterBack).toBe('all')
})
