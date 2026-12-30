/**
 * Unit Tests: the settings page in the server's HTML
 *
 * The server does not know what this browser stored, and the store holds it
 * before React hydrates. The page used to be a gray block until then; now the
 * server sends the page itself with the switch off, and the browser turns it
 * on after it has taken the HTML over. What a press does is checked in a
 * browser (e2e/logged-in/settings.spec.ts).
 *
 * @see src/app/settings/SettingsClient.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { act } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, test } from 'vitest'

import { SettingsClient } from '@/app/settings/SettingsClient'
import settingsReducer, {
  setCompactMode,
} from '@/lib/redux/slices/settingsSlice'

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
})

/** The page with a store in which Compact Mode is on or off. */
function settingsPage(isCompactMode: boolean) {
  const store = configureStore({ reducer: { settings: settingsReducer } })
  store.dispatch(setCompactMode(isCompactMode))
  return (
    <Provider store={store}>
      <SettingsClient severalBoards={{ isAllowed: false, at: 0 }} />
    </Provider>
  )
}

describe('the settings page', () => {
  // Value: protects=who uses Compact Mode gets the settings page without a hydration error, and the switch shows the stored choice; fails_when=the first render of the browser reads the stored setting, which the server did not have; why_new=the page rendered nothing before it had mounted; seam=renderToString in happy-dom; no_claim=how it looks
  test('comes from the server with the switch off and shows the stored choice once it has hydrated', async () => {
    // Arrange: the server has the default, this browser stored Compact Mode
    const container = document.createElement('div')
    container.append(
      ...new DOMParser().parseFromString(
        renderToString(settingsPage(false)),
        'text/html',
      ).body.childNodes,
    )
    document.body.append(container)
    const readSwitch = (): string | null | undefined =>
      container.querySelector('[role="switch"]')?.getAttribute('aria-checked')
    expect(readSwitch()).toBe('false')
    expect(container.querySelector('h1')?.textContent).toBe('Settings')

    // Act
    const hydrationErrors: string[] = []
    await act(async () => {
      root = hydrateRoot(container, settingsPage(true), {
        onRecoverableError: (error) => hydrationErrors.push(String(error)),
      })
    })

    // Assert
    expect(hydrationErrors).toEqual([])
    expect(readSwitch()).toBe('true')
  })
})
