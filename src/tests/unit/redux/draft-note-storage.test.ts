/**
 * Unit Tests: drafts of notes in two tabs of one browser (issue #438)
 *
 * Each tab holds its own copy of the state and writes all of it. A storage of
 * the test stands for a tab: they share localStorage, and each gets a
 * sessionStorage of its own.
 *
 * @see src/lib/redux/draft-note-storage.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createDraftNoteStorage } from '@/lib/redux/draft-note-storage'
import type { DraftNotes } from '@/lib/redux/slices/draftSlice'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

const GITBOX = 'user-1/laststance/gitbox'
const NSX = 'user-1/laststance/nsx'

/** The repository of {@link GITBOX}, as a note dialog names it. */
const GITBOX_REPOSITORY = toRepoIdentifier('laststance', 'gitbox')
const isNeverSaved = (): boolean => false

/** A draft typed at a time. */
const draft = (repoKey: string, content: string, lastModified: number) => ({
  repoKey,
  content,
  links: [],
  lastModified,
})

/** The state as the middleware hands it over. */
const stateWith = (notes: DraftNotes, theme = 'system'): string =>
  JSON.stringify({
    version: 0,
    state: { settings: { theme }, draft: { notes } },
  })

const readState = (text: string | null) =>
  (
    JSON.parse(text!) as {
      state: { settings: { theme: string }; draft: { notes: DraftNotes } }
    }
  ).state

/** The text of each draft in localStorage. */
const readSharedTexts = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(
      readState(localStorage.getItem('gitbox-state')).draft.notes,
    ).map(([repoKey, { content }]) => [repoKey, content]),
  )

/** A page of a tab. The same `session` again is a reload of that tab. */
function openTab(session: Storage): ReturnType<typeof createDraftNoteStorage> {
  vi.stubGlobal('sessionStorage', session)
  const storage = createDraftNoteStorage()
  storage.getItem('gitbox-state')
  /** Each tab reads and writes its own sessionStorage. */
  const inThisTab =
    <Args extends unknown[], Result>(run: (...args: Args) => Result) =>
    (...args: Args): Result => {
      vi.stubGlobal('sessionStorage', session)
      return run(...args)
    }
  return {
    ...storage,
    getItem: inThisTab(storage.getItem),
    setItem: inThisTab(storage.setItem),
    readDrafts: inThisTab(storage.readDrafts),
    forgetDrafts: inThisTab(storage.forgetDrafts),
  }
}

/** A sessionStorage of its own. */
function createSession(): Storage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: (): void => items.clear(),
    key: () => null,
    get length() {
      return items.size
    },
  }
}

describe('drafts of notes in two tabs', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('gitbox-state', stateWith({}))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('a tab that was open before does not drop the draft of another repository', () => {
    // Arrange
    const first = openTab(createSession())
    const second = openTab(createSession())
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the second tab', 1) }),
    )

    // Act
    first.setItem(
      'gitbox-state',
      stateWith({ [NSX]: draft(NSX, 'typed in the first tab', 2) }),
    )

    // Assert
    expect(readSharedTexts()).toEqual({
      [GITBOX]: 'typed in the second tab',
      [NSX]: 'typed in the first tab',
    })
  })

  test('nor does it when only its theme changes', () => {
    // Arrange
    const first = openTab(createSession())
    const second = openTab(createSession())
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the second tab', 1) }),
    )

    // Act
    first.setItem('gitbox-state', stateWith({}, 'rust'))

    // Assert
    expect(readSharedTexts()).toEqual({ [GITBOX]: 'typed in the second tab' })
    expect(readState(localStorage.getItem('gitbox-state')).settings.theme).toBe(
      'rust',
    )
  })

  test('a saved draft goes, and does not come back from a tab that had read it', () => {
    // Arrange: both tabs have read it
    localStorage.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed before', 1) }),
    )
    const first = openTab(createSession())
    const second = openTab(createSession())

    // Act: saved in the first one; the second one changes its theme
    first.setItem('gitbox-state', stateWith({}))
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed before', 1) }, 'rust'),
    )

    // Assert
    expect(readSharedTexts()).toEqual({})
    expect(second.readDrafts(GITBOX_REPOSITORY, isNeverSaved)).toEqual({})
  })

  test('Save in one tab leaves what another tab typed since for the same repository', () => {
    // Arrange
    const first = openTab(createSession())
    const second = openTab(createSession())
    first.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the first tab', 1) }),
    )
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the second tab', 2) }),
    )

    // Act
    first.setItem('gitbox-state', stateWith({}))

    // Assert
    expect(readSharedTexts()).toEqual({ [GITBOX]: 'typed in the second tab' })
  })

  test('a reload shows the text of this tab, also when another tab typed later', () => {
    // Arrange
    const firstSession = createSession()
    const first = openTab(firstSession)
    const second = openTab(createSession())
    first.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the first tab', 1) }),
    )
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in the second tab', 2) }),
    )

    // Act
    const reloaded = openTab(firstSession).getItem('gitbox-state')

    // Assert
    expect(readState(reloaded).draft.notes[GITBOX]?.content).toBe(
      'typed in the first tab',
    )
    expect(readSharedTexts()).toEqual({ [GITBOX]: 'typed in the second tab' })
  })

  test('of two texts for one repository the one typed later stays, whichever is written last', () => {
    // Arrange: the first tab typed first, and its write waits
    const session = createSession()
    const first = openTab(session)
    const second = openTab(createSession())
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed later', 2) }),
    )

    // Act
    first.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed first', 1) }),
    )

    // Assert: the first tab still has its own after a reload
    expect(readSharedTexts()).toEqual({ [GITBOX]: 'typed later' })
    expect(
      readState(openTab(session).getItem('gitbox-state')).draft.notes[GITBOX]
        ?.content,
    ).toBe('typed first')
  })

  test('a tab writes nothing while it only knows what other tabs stored', () => {
    // Arrange
    const first = openTab(createSession())
    const second = openTab(createSession())
    second.setItem(
      'gitbox-state',
      stateWith(
        { [GITBOX]: draft(GITBOX, 'typed in the second tab', 1) },
        'rust',
      ),
    )

    first.knowState({ settings: { theme: 'system' } })

    // Act: the first tab opens a note, and its theme is still the old one
    const drafts = first.readDrafts(GITBOX_REPOSITORY, isNeverSaved)
    first.setItem('gitbox-state', stateWith(drafts, 'system'))

    // Assert
    expect(drafts[GITBOX]?.content).toBe('typed in the second tab')
    expect(readState(localStorage.getItem('gitbox-state')).settings.theme).toBe(
      'rust',
    )
  })

  test('a text another tab has saved does not hide what was typed there afterwards', () => {
    // Arrange: typed in the first tab, saved in the second, which typed again
    const first = openTab(createSession())
    first.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed first, then saved', 1) }),
    )
    const second = openTab(createSession())
    second.setItem('gitbox-state', stateWith({}))
    second.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed after the save', 2) }),
    )

    // Act
    const drafts = first.readDrafts(
      GITBOX_REPOSITORY,
      ({ content }) => content === 'typed first, then saved',
    )

    // Assert
    expect(drafts[GITBOX]?.content).toBe('typed after the save')
  })

  test('Save on a page that Back brought out leaves what was typed in this tab since', () => {
    // Arrange: the tab went on to a second page, which typed later, and
    // another tab has the shared place
    const session = createSession()
    const pageBefore = openTab(session)
    pageBefore.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed on the page before', 1) }),
    )
    openTab(session).setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed on the page after', 2) }),
    )
    openTab(createSession()).setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed in another tab', 3) }),
    )

    // Act
    pageBefore.setItem('gitbox-state', stateWith({}))

    // Assert
    expect(
      readState(openTab(session).getItem('gitbox-state')).draft.notes[GITBOX]
        ?.content,
    ).toBe('typed on the page after')
    expect(readSharedTexts()).toEqual({ [GITBOX]: 'typed in another tab' })
  })

  test('a browser that stores nothing keeps the typed text while the page is open', () => {
    // Arrange
    const refusing: Storage = {
      ...createSession(),
      length: 0,
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    vi.stubGlobal('localStorage', refusing)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const page = openTab(refusing)
    page.setItem(
      'gitbox-state',
      stateWith({ [GITBOX]: draft(GITBOX, 'typed here', 1) }),
    )

    // Act: the note is opened again
    const drafts = page.readDrafts(GITBOX_REPOSITORY, isNeverSaved)

    // Assert
    expect(drafts[GITBOX]?.content).toBe('typed here')
  })

  test('sign-out forgets the drafts all tabs share and those of this tab, and keeps the theme', () => {
    // Arrange
    localStorage.setItem('gitbox-state', stateWith({}, 'rust'))
    const session = createSession()
    const first = openTab(session)
    const second = openTab(createSession())
    second.setItem(
      'gitbox-state',
      stateWith({ [NSX]: draft(NSX, 'typed in the second tab', 1) }, 'rust'),
    )
    first.setItem(
      'gitbox-state',
      stateWith(
        { [GITBOX]: draft(GITBOX, 'typed in the first tab', 2) },
        'rust',
      ),
    )

    // Act
    first.forgetDrafts()
    first.setItem('gitbox-state', stateWith({}, 'rust'))

    // Assert
    expect(readSharedTexts()).toEqual({})
    expect(
      readState(openTab(session).getItem('gitbox-state')).draft.notes,
    ).toEqual({})
    expect(readState(localStorage.getItem('gitbox-state')).settings.theme).toBe(
      'rust',
    )
  })

  test('after sign-out the settings of this tab are written, also when they have not changed', () => {
    // Arrange: another tab stored a setting that goes with the account
    const first = openTab(createSession())
    first.knowState({ settings: { theme: 'system' } })
    localStorage.setItem('gitbox-state', stateWith({}, 'of the other tab'))

    // Act
    first.forgetDrafts()
    first.setItem('gitbox-state', stateWith({}, 'system'))

    // Assert
    expect(readState(localStorage.getItem('gitbox-state')).settings.theme).toBe(
      'system',
    )
  })

  test.each([
    { what: 'nothing is stored', stored: null },
    { what: 'the stored text is no state', stored: 'broken{' },
  ])('hands on what it finds when $what', ({ stored }) => {
    // Arrange
    localStorage.clear()
    if (stored !== null) localStorage.setItem('gitbox-state', stored)

    // Act
    const read = openTab(createSession()).getItem('gitbox-state')

    // Assert: the middleware reports it
    expect(read).toBe(stored)
  })
})
