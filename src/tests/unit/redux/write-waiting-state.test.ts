/**
 * Unit Tests: what a page writes when it is hidden or left (issue #438)
 *
 * @see src/lib/redux/store.ts
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import { updateDraftNote } from '@/lib/redux/slices/draftSlice'

const storeTheme = (theme: string): void =>
  localStorage.setItem(
    'gitbox-state',
    JSON.stringify({
      version: 0,
      state: { settings: { theme }, draft: { notes: {} } },
    }),
  )

/** The store of a page that has just read localStorage. */
async function openPage() {
  vi.resetModules()
  const page = await import('@/lib/redux/store')
  await vi.waitFor(() => expect(page.storageApi.hasHydrated()).toBe(true))
  return page
}

describe('a page that is hidden or left', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  test('writes the last keys at once', async () => {
    // Arrange
    storeTheme('rust')
    const { store, writeWaitingState } = await openPage()
    store.dispatch(
      updateDraftNote({
        repoKey: 'user-1/laststance/gitbox',
        content: 'the last keys',
        links: [],
      }),
    )
    expect(localStorage.getItem('gitbox-state')).not.toContain('the last keys')

    // Act
    writeWaitingState()

    // Assert
    expect(localStorage.getItem('gitbox-state')).toContain('the last keys')
    expect(localStorage.getItem('gitbox-state')).toContain('"theme":"rust"')
  })

  test('leaves the newer settings of another tab when nothing has changed here', async () => {
    // Arrange
    storeTheme('rust')
    const { writeWaitingState } = await openPage()
    storeTheme('mint')

    // Act
    writeWaitingState()

    // Assert
    expect(localStorage.getItem('gitbox-state')).toContain('"theme":"mint"')
  })
})
