/**
 * Draft Note Storage
 *
 * Stands between the storage middleware and localStorage, for the drafts of
 * notes. The middleware hands over all persisted slices as one text and reads
 * them once per page load, so a tab that was open first wrote over every draft
 * another tab had stored since, of any repository.
 */

import {
  createSafeLocalStorage,
  createSafeSessionStorage,
} from '@laststance/redux-storage-middleware'
import { destr } from 'destr'

import type { RepoIdentifier } from '@/lib/types/domain-primitives'

import { PERSISTED_STATE_KEY } from './persisted-slices'
import type { DraftNote, DraftNotes } from './slices/draftSlice'

/**
 * sessionStorage key of the drafts typed in this tab. It lives as long as the
 * tab and survives a reload, and no other tab can write over it.
 */
export const TYPED_DRAFTS_KEY = 'gitbox-typed-drafts'

/** What the middleware stores, as far as this module looks at it. */
interface StoredState {
  version: number
  state: Record<string, unknown> & { draft?: { notes?: DraftNotes } }
}

/**
 * Builds the storage the middleware writes to.
 *
 * A write changes only the drafts that were typed or deleted in this tab since
 * it last read or wrote, one repository at a time. Everything else in the
 * stored `draft` slice stays as it is by then. `settings` is written as the
 * middleware hands it over.
 *
 * Two tabs that type for the same repository share one place, and the later
 * text has it. Each tab keeps its own in sessionStorage too, and shows that one
 * after a reload.
 *
 * Used once by `src/lib/redux/store.ts`; a test builds one for each tab.
 *
 * @returns
 * - `getItem`, `setItem`, `removeItem`: for the middleware
 * - `knowState`: the state the page started with, so a write knows its changes
 * - `readDrafts`: the drafts as a page that is loaded now would have them, for
 *   the note of a repository that was just read
 * - `forgetDrafts`: empties the drafts in both storages, for sign-out
 * @example
 * createStorageMiddleware({ storage: createDraftNoteStorage(), ... })
 */
export function createDraftNoteStorage(): {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
  knowState: (persistedState: StoredState['state']) => void
  readDrafts: (
    repoKey: RepoIdentifier,
    isSaved: (draft: DraftNote) => boolean,
  ) => DraftNotes
  forgetDrafts: () => void
} {
  const shared = createSafeLocalStorage()
  const ofThisTab = createSafeSessionStorage()

  /** The version of each draft when this tab last read or wrote it. */
  let knownVersions: Record<string, number> = {}
  /** The rest of the state when this tab last read or wrote it. */
  let knownRest: string | null = null

  /** The drafts typed in this tab when its sessionStorage does not take them. */
  let refusedDrafts: DraftNotes | null = null

  /** Read each time: Back can show a page from before the last ones. */
  const readTypedDrafts = (): DraftNotes => ({
    ...(refusedDrafts ??
      parseObject<DraftNotes>(ofThisTab.getItem(TYPED_DRAFTS_KEY))),
  })

  const storeTypedDrafts = (drafts: DraftNotes): void => {
    const text = JSON.stringify(drafts)
    ofThisTab.setItem(TYPED_DRAFTS_KEY, text)
    // The browser can be full, or set to store nothing. The page is the only
    // place of the text then
    refusedDrafts = ofThisTab.getItem(TYPED_DRAFTS_KEY) === text ? null : drafts
  }

  /** The drafts of all tabs, those of this one over them. */
  const takeDrafts = (stored: StoredState | null): DraftNotes => {
    const drafts = { ...stored?.state.draft?.notes, ...readTypedDrafts() }
    knownVersions = readVersions(drafts)
    return drafts
  }

  return {
    getItem: (key) => {
      const text = shared.getItem(key)
      const stored = parseStoredState(text)
      // The middleware tells a value that cannot be read
      if (!stored) return text

      return JSON.stringify(withDrafts(stored, takeDrafts(stored)))
    },

    setItem: (key, value): void => {
      const next = parseStoredState(value)
      if (!next) {
        shared.setItem(key, value)
        return
      }
      const drafts = next.state.draft?.notes ?? {}
      const versions = readVersions(drafts)
      const changedKeys = [
        ...new Set([...Object.keys(knownVersions), ...Object.keys(versions)]),
      ].filter((repoKey) => versions[repoKey] !== knownVersions[repoKey])
      const rest = readRest(next.state)
      // Only drafts of other tabs were read: they are stored already
      if (changedKeys.length === 0 && rest === knownRest) return

      const storedDrafts = {
        ...parseStoredState(shared.getItem(key))?.state.draft?.notes,
      }
      const typed = readTypedDrafts()
      for (const repoKey of changedKeys) {
        const draft = drafts[repoKey]
        const storedVersion = storedDrafts[repoKey]?.lastModified
        if (draft) {
          typed[repoKey] = draft
          // This write waited, and another tab can have typed later
          if ((storedVersion ?? 0) < draft.lastModified) {
            storedDrafts[repoKey] = draft
          }
          continue
        }
        // Saved or thrown away here. What was typed since stays, in another
        // tab or on a page of this one that Back has left
        const version = knownVersions[repoKey]
        if (typed[repoKey]?.lastModified === version) {
          Reflect.deleteProperty(typed, repoKey)
        }
        if (storedVersion === version) {
          Reflect.deleteProperty(storedDrafts, repoKey)
        }
      }
      shared.setItem(key, JSON.stringify(withDrafts(next, storedDrafts)))
      storeTypedDrafts(typed)
      knownVersions = versions
      knownRest = rest
    },

    removeItem: (key): void => shared.removeItem(key),

    knowState: (persistedState): void => {
      knownRest = readRest(persistedState)
    },

    readDrafts: (repoKey, isSaved) => {
      const typed = readTypedDrafts()
      for (const [draftKey, draft] of Object.entries(typed)) {
        // Another tab opened this text and saved it. It would hide what was
        // typed there afterwards
        if (draftKey.endsWith(`/${repoKey}`) && isSaved(draft)) {
          Reflect.deleteProperty(typed, draftKey)
        }
      }
      storeTypedDrafts(typed)
      return takeDrafts(parseStoredState(shared.getItem(PERSISTED_STATE_KEY)))
    },

    forgetDrafts: (): void => {
      storeTypedDrafts({})
      knownVersions = {}
      // The next write goes through, also when nothing has changed here: other
      // tabs can have stored settings that go with the account
      knownRest = null
      const stored = parseStoredState(shared.getItem(PERSISTED_STATE_KEY))
      if (!stored) return
      shared.setItem(
        PERSISTED_STATE_KEY,
        JSON.stringify(withDrafts(stored, {})),
      )
    },
  }
}

/** The storage of this tab. */
export const draftNoteStorage = createDraftNoteStorage()

function readVersions(drafts: DraftNotes): Record<string, number> {
  return Object.fromEntries(
    Object.entries(drafts).map(([repoKey, draft]) => [
      repoKey,
      draft.lastModified,
    ]),
  )
}

/** All but the drafts, to be compared. */
function readRest(state: StoredState['state']): string {
  return JSON.stringify({ ...state, draft: undefined })
}

function withDrafts(stored: StoredState, notes: DraftNotes): StoredState {
  return {
    ...stored,
    state: { ...stored.state, draft: { ...stored.state.draft, notes } },
  }
}

/** Reads what the middleware stored, or `null` when it is something else. */
function parseStoredState(text: string | null): StoredState | null {
  const parsed = parseObject<Partial<StoredState>>(text)
  return typeof parsed.state === 'object' && parsed.state !== null
    ? (parsed as StoredState)
    : null
}

/** Reads a stored object. An empty one when nothing readable is there. */
function parseObject<Shape extends object>(text: string | null): Shape {
  const parsed = destr<unknown>(text)
  return (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Shape
}
