/**
 * Redux Toolkit Store Configuration
 *
 * Application-wide state management store
 * - boardSlice: Board state (not persisted: the server sends it with every page)
 * - boardSyncSlice: Pending board writes and refreshes (not persisted)
 * - pageSwitchesSlice: The pages that are turned off, as the server last said (not persisted)
 * - portfolioSlice: Stages, priorities and next actions saved since the load (not persisted)
 * - settingsSlice: Settings (theme, language)
 * - storageMiddleware: LocalStorage synchronization
 *
 * Note: GitHub API calls use Server Actions (lib/actions/github.ts) instead of
 * RTK Query for security reasons (HTTP-only cookie token access).
 */
import { createStorageMiddleware } from '@laststance/redux-storage-middleware'
import { combineReducers, configureStore } from '@reduxjs/toolkit'
import type { TypedUseSelectorHook } from 'react-redux'
import { useDispatch, useSelector, useStore } from 'react-redux'

import type { RepoIdentifier } from '@/lib/types/domain-primitives'

import { draftNoteStorage } from './draft-note-storage'
import {
  PERSISTED_SLICE_NAMES,
  PERSISTED_STATE_KEY,
  PERSISTED_STATE_SAVE_DELAY_MS,
  mergePersistedSlices,
} from './persisted-slices'
import boardReducer from './slices/boardSlice'
import boardSyncReducer from './slices/boardSyncSlice'
import draftReducer, {
  draftNotesRead,
  type DraftNote,
} from './slices/draftSlice'
import pageSwitchesReducer from './slices/pageSwitchesSlice'
import portfolioReducer from './slices/portfolioSlice'
import settingsReducer from './slices/settingsSlice'

/**
 * All reducers. Exported for {@link OnboardingRun}, whose mock page has a store
 * of its own that is never written to the browser.
 */
export const rootReducer = combineReducers({
  board: boardReducer,
  boardSync: boardSyncReducer,
  draft: draftReducer,
  pageSwitches: pageSwitchesReducer,
  portfolio: portfolioReducer,
  settings: settingsReducer,
})

/** The state as localStorage has it from this tab. `null` until it was read. */
let writtenState: ReturnType<typeof rootReducer> | null = null

// Storage middleware configuration with new API
// Returns hydration-wrapped reducer automatically
const {
  middleware: storageMiddleware,
  reducer: hydratedReducer,
  api: storageApi,
} = createStorageMiddleware({
  rootReducer, // Required: pass root reducer
  key: PERSISTED_STATE_KEY,
  slices: [...PERSISTED_SLICE_NAMES], // Persist these slices to localStorage
  // Keeps the drafts of other tabs. Not on the server: with a storage of our
  // own the middleware would read there too
  storage: typeof window === 'undefined' ? undefined : draftNoteStorage,
  onHydrationComplete: (state) => {
    writtenState = state
    const { settings, draft } = state
    draftNoteStorage.knowState({ settings, draft })
  },
  onSaveComplete: (state) => {
    writtenState = state
  },
  // Sign-out waits this long so the write is in place before the redirect
  performance: { debounceMs: PERSISTED_STATE_SAVE_DELAY_MS },
  // Reads back those slices only: a browser that used the app before still
  // holds a `board` slice, which must not reach the store
  merge: mergePersistedSlices,
})

// Exposed so hooks (e.g. useTheme) can gate effects on localStorage hydration
// completion — avoids transient "initial Redux state" values being applied to
// the DOM in the microtask window before `ACTION_HYDRATE_COMPLETE` fires.
export { storageApi }

export const store = configureStore({
  // Use returned reducer (already hydration-wrapped)
  reducer: hydratedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        // Allow Date objects in Redux state
        ignoredActionPaths: ['meta.arg', 'payload.timestamp'],
      },
    }).concat(storageMiddleware),
  devTools: process.env.NODE_ENV !== 'production',
})

/**
 * Writes a change that still waits for its {@link PERSISTED_STATE_SAVE_DELAY_MS}.
 *
 * The middleware drops it when the page goes away: the last keys of a note were
 * lost, and a draft that was saved was still there. Called by
 * {@link ReduxProvider} when the page is hidden or left, and before the drafts
 * are read again.
 */
export function writeWaitingState(): void {
  const state = store.getState()
  const { settings, draft } = state
  // Nothing was read yet, or nothing has changed since: another tab may have
  // written newer settings
  if (
    writtenState === null ||
    (writtenState.settings === settings && writtenState.draft === draft)
  ) {
    return
  }
  draftNoteStorage.setItem(
    PERSISTED_STATE_KEY,
    // As the middleware writes it
    JSON.stringify({ version: 0, state: { settings, draft } }),
  )
  writtenState = state
}

/**
 * Brings the drafts other tabs stored since this page was loaded into the
 * store. A note dialog would open without such a draft, and the first key typed
 * there would write over it. Called by {@link useNoteModal} before it opens.
 *
 * @param repoKey - Lowercase `owner/name` of the repository.
 * @param isSaved - Whether a draft of it holds nothing the server has not got.
 */
export function readDraftsOfOtherTabs(
  repoKey: RepoIdentifier,
  isSaved: (draft: DraftNote) => boolean,
): void {
  // First: what is typed here must be known as typed here
  writeWaitingState()
  store.dispatch(draftNotesRead(draftNoteStorage.readDrafts(repoKey, isSaved)))
}

// TypeScript type definitions
export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch

// Typed hooks (recommended to export in separate file, but simplified here)
export const useAppDispatch = () => useDispatch<AppDispatch>()
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector
/**
 * Gives a callback access to the live store. Exists because a callback that
 * resumes after an `await` holds the selector values of the render that
 * created it, and some decisions need the state as it is now. Called by
 * {@link useBoardServerSync}. Components keep using {@link useAppSelector} for
 * anything they render: `getState()` does not subscribe.
 *
 * @returns The Redux store of the surrounding provider.
 * @example
 * const store = useAppStore()
 * const onSaveFailed = () => {
 *   store.getState().board.repoCards // => the cards on screen right now
 * }
 */
export const useAppStore = () => useStore<RootState>()
