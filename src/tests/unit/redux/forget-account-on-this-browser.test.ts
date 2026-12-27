/**
 * Unit Tests: leaving an account drops what it left in this browser
 *
 * Sign-out and account deletion empty the unsaved notes and the remembered
 * move destinations, and names of repositories an earlier version stored go
 * with them. The theme stays, and localStorage is written before the server
 * action redirects.
 */

import { createStorageMiddleware } from '@laststance/redux-storage-middleware'
import { combineReducers, configureStore } from '@reduxjs/toolkit'
import { describe, expect, test, vi } from 'vitest'

import { forgetAccountOnThisBrowser } from '@/lib/redux/forget-account-on-this-browser'
import {
  PERSISTED_STATE_SAVE_DELAY_MS,
  mergePersistedSlices,
} from '@/lib/redux/persisted-slices'
import draftReducer, { updateDraftNote } from '@/lib/redux/slices/draftSlice'
import settingsReducer, {
  setMoveDestination,
  setTheme,
} from '@/lib/redux/slices/settingsSlice'

describe('forgetAccountOnThisBrowser', () => {
  test('drops the notes and the last move that another tab stored after this page was loaded', async () => {
    // Arrange: the store of the app, which has read an empty browser
    localStorage.clear()
    sessionStorage.clear()
    const page = await import('@/lib/redux/store')
    await vi.waitFor(() => expect(page.storageApi.hasHydrated()).toBe(true))
    page.store.dispatch(
      updateDraftNote({
        repoKey: 'user-1/laststance/nsx',
        content: 'typed in this tab',
        links: [],
      }),
    )
    page.writeWaitingState()
    expect(sessionStorage.getItem('gitbox-typed-drafts')).toContain(
      'typed in this tab',
    )
    localStorage.setItem(
      'gitbox-state',
      JSON.stringify({
        version: 0,
        state: {
          settings: {
            moveDestinationByBoard: { 'board-work': 'board-archive' },
          },
          draft: {
            notes: {
              'user-1/laststance/gitbox': {
                repoKey: 'user-1/laststance/gitbox',
                content: 'typed in another tab',
                links: [],
                lastModified: 1,
              },
            },
          },
        },
      }),
    )

    // Act
    await forgetAccountOnThisBrowser(page.store)

    // Assert
    const stored = localStorage.getItem('gitbox-state')
    expect(stored).toContain('"notes":{}')
    expect(stored).toContain('"moveDestinationByBoard":{}')
    expect(sessionStorage.getItem('gitbox-typed-drafts') ?? '').not.toContain(
      'typed in this tab',
    )
  })

  test('drops the unsaved note, the last move and what an earlier version kept about repositories, and keeps the theme in localStorage', async () => {
    // Arrange: the middleware writes only after it has read localStorage
    localStorage.clear()
    localStorage.setItem(
      'gitbox-state',
      JSON.stringify({
        version: 0,
        state: {
          settings: {
            theme: 'dark',
            noteEditorHeight: 400,
            noteEditorOpenByRepo: { 'laststance/gitbox': false },
          },
        },
      }),
    )
    const rootReducer = combineReducers({
      draft: draftReducer,
      settings: settingsReducer,
    })
    const { middleware, reducer, api } = createStorageMiddleware({
      rootReducer,
      key: 'gitbox-state',
      slices: ['settings', 'draft'],
      merge: mergePersistedSlices,
      performance: { debounceMs: PERSISTED_STATE_SAVE_DELAY_MS },
    })
    const store = configureStore({
      reducer,
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware().concat(middleware),
    })
    await api.rehydrate()
    store.dispatch(
      updateDraftNote({
        repoKey: 'user-1/laststance/gitbox',
        content: 'a sentence not saved yet',
        links: [],
      }),
    )
    store.dispatch(setTheme('rust'))
    store.dispatch(
      setMoveDestination({
        sourceBoardId: 'board-work',
        destinationBoardId: 'board-archive',
      }),
    )

    // Act
    await forgetAccountOnThisBrowser(store)

    // Assert
    expect(store.getState().draft.notes).toEqual({})
    expect(store.getState().settings.theme).toBe('rust')
    expect(store.getState().settings.moveDestinationByBoard).toEqual({})
    const stored = JSON.parse(localStorage.getItem('gitbox-state') ?? '{}') as {
      state: {
        draft: { notes: Record<string, unknown> }
        settings: {
          theme: string
          moveDestinationByBoard: Record<string, string>
        }
      }
    }
    expect(stored.state.draft.notes).toEqual({})
    expect(stored.state.settings.theme).toBe('rust')
    expect(stored.state.settings.moveDestinationByBoard).toEqual({})
    // From a version that kept names of repositories under this key
    expect(stored.state.settings).not.toHaveProperty('noteEditorOpenByRepo')
  })
})
