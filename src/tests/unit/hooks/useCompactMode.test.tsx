/**
 * Unit Tests: useCompactMode()
 *
 * The switch Compact Mode had no effect: it was stored and nothing read it.
 * What the `compact:` classes then change is measured in
 * `e2e/logged-in/compact-mode.spec.ts`.
 *
 * @see src/hooks/use-compact-mode.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { useCompactMode } from '@/hooks/use-compact-mode'
import settingsReducer, {
  setCompactMode,
} from '@/lib/redux/slices/settingsSlice'

let hasHydrated = true
vi.mock('@/hooks/use-storage-hydrated', () => ({
  useStorageHydrated: () => hasHydrated,
}))

/** Runs the hook in a store of its own and returns that store. */
function renderWithStore() {
  const store = configureStore({ reducer: { settings: settingsReducer } })
  renderHook(() => useCompactMode(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    ),
  })
  return store
}

describe('useCompactMode()', () => {
  afterEach(() => {
    hasHydrated = true
    document.documentElement.removeAttribute('data-density')
  })

  test('makes the page compact while the switch is on, and only then', () => {
    // Arrange
    const store = renderWithStore()
    expect(document.documentElement).not.toHaveAttribute('data-density')

    // Act and assert: on
    act(() => {
      store.dispatch(setCompactMode(true))
    })
    expect(document.documentElement).toHaveAttribute('data-density', 'compact')

    // Act and assert: off again
    act(() => {
      store.dispatch(setCompactMode(false))
    })
    expect(document.documentElement).not.toHaveAttribute('data-density')
  })

  // Value: protects=a compact page does not grow and shrink again while it loads; fails_when=the hook applies the initial state before the stored settings are back; why_new=the script in the head has set the attribute by then; seam=none; no_claim=the script itself
  test('leaves the page as the head script made it until the stored settings are back', () => {
    // Arrange
    hasHydrated = false
    document.documentElement.setAttribute('data-density', 'compact')

    // Act
    renderWithStore()

    // Assert
    expect(document.documentElement).toHaveAttribute('data-density', 'compact')
  })
})
