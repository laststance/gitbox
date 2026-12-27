/**
 * Unit Tests: useNoteModalDraft Hook
 *
 * The note of a card holds 20,000 characters, and from 18,000 on its counter
 * changes color. That color is the one the other counters of the app use
 * near their limit: orange 800 on the light themes and orange 300 on the
 * dark ones. The counter was orange 500, which is between 2.4:1 and 2.9:1 on
 * the dialog of a light theme.
 *
 * @see src/hooks/board/useNoteModalDraft.ts
 * @see src/tests/unit/styles/comment-counter-contrast.test.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import type { ProjectLink } from '@/components/ui/editable-url-item'
import { useNoteModalDraft } from '@/hooks/board/useNoteModalDraft'
import { ActionUserError } from '@/lib/actions/types'
import draftReducer, { updateDraftNote } from '@/lib/redux/slices/draftSlice'
import { toRepoCardId } from '@/lib/types/brands'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

/**
 * Renders the hook for an open note dialog of a card without a draft.
 * @param noteLength - Number of characters of the note the card has.
 * @returns What the hook gives the dialog.
 * @example
 * renderNoteDraft(18000).charCountClass // the class of the counter near the limit
 */
function renderNoteDraft(
  noteLength: number,
): ReturnType<typeof useNoteModalDraft> {
  const store = configureStore({ reducer: { draft: draftReducer } })
  const { result } = renderHook(
    () =>
      useNoteModalDraft({
        cardId: toRepoCardId('card-1'),
        userId: 'user-1',
        repoKey: 'laststance/gitbox',
        initialNote: 'x'.repeat(noteLength),
        initialLinks: [],
        savedAt: null,
        isOpen: true,
        onSave: vi.fn(),
        onClose: vi.fn(),
        cardTitle: 'laststance/gitbox',
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    },
  )
  return result.current
}

describe('useNoteModalDraft', () => {
  // Value: protects=the counter of a note close to its limit can be read on the dialog in every theme; fails_when=the counter gets a color that is not the one the contrast test computes, as the orange 500 it had (2.4:1 to 2.9:1 on a light theme); why_new=the hook had no test, and the three other counters of the app were changed without this one; seam=none; no_claim=the contrast of the two colors, which comment-counter-contrast.test.ts computes
  test('colors the counter of a note close to its limit as the other counters of the app', () => {
    // Arrange & Act: 18,000 of 20,000 characters
    const noteDraft = renderNoteDraft(18000)

    // Assert
    expect(noteDraft.charCount).toBe(18000)
    expect(noteDraft.charCountClass).toBe('text-sm text-right text-warning')
  })

  // Value: protects=the warning token of the counter is a sign that the limit is near, not its usual color; fails_when=the warning starts below 18,000 characters or the counter is never muted; why_new=the hook had no test; seam=none; no_claim=none
  test('leaves the counter of a shorter note muted', () => {
    // Arrange & Act: one character below the warning
    const noteDraft = renderNoteDraft(17999)

    // Assert
    expect(noteDraft.charCount).toBe(17999)
    expect(noteDraft.charCountClass).toBe(
      'text-sm text-right text-muted-foreground',
    )
  })

  describe('saving', () => {
    beforeEach(() => {
      vi.mocked(toast.success).mockClear()
      vi.mocked(toast.error).mockClear()
    })

    /**
     * Renders the hook for an open note dialog with its own store and save.
     * @param onSave - What saving does (the server action behind it).
     * @returns The hook's result and the store, to read the draft.
     * @example
     * renderNoteDialog(vi.fn().mockResolvedValue(undefined)).store.getState().draft
     */
    function renderNoteDialog(onSave: () => Promise<void>) {
      const store = configureStore({ reducer: { draft: draftReducer } })
      const hook = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-1'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: 'old note',
            initialLinks: [],
            savedAt: null,
            isOpen: true,
            onSave,
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )
      return { ...hook, store }
    }

    // Value: protects=a note the server refused is not lost (issue #216 review, Codex O1); fails_when=handleSave deletes the draft or says "saved" for a refused save again; why_new=no test saved a note through this hook; seam=none; no_claim=the server action's own refusal (mocked onSave)
    test('keeps the typed note as a draft and says the save failed when the server refuses it', async () => {
      // Arrange
      const onSave = vi
        .fn()
        .mockRejectedValue(new Error('Failed to save project information'))
      const { result, store } = renderNoteDialog(onSave)
      act(() => {
        result.current.handleNoteChange('typed before the refusal')
      })

      // Act
      await act(async () => {
        await result.current.handleSave()
      })

      // Assert
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed before the refusal')
      expect(toast.success).not.toHaveBeenCalled()
      expect(toast.error).toHaveBeenCalledWith('Failed to save project info', {
        description:
          'Failed to save project information. Your text is kept: open the note again to save it.',
      })
    })

    // Value: protects=a failed save without a server message still reads as one sentence each, without a doubled full stop (pre-landing review of #216); fails_when=the fallback loses its sentence or gets a second period; why_new=the test above covers a server message without punctuation only; seam=none; no_claim=what a Server Action rejects with in the browser (mocked onSave)
    test('says to try again in one sentence when a failed save carries no message', async () => {
      // Arrange
      const onSave = vi.fn().mockRejectedValue('connection lost')
      const { result } = renderNoteDialog(onSave)
      act(() => {
        result.current.handleNoteChange('typed before the failure')
      })

      // Act
      await act(async () => {
        await result.current.handleSave()
      })

      // Assert
      expect(toast.error).toHaveBeenCalledWith('Failed to save project info', {
        description:
          'Please try again. Your text is kept: open the note again to save it.',
      })
    })

    // Value: protects="saved" is said only for a save the server confirmed; fails_when=the success toast comes before the answer again, or the draft stays after a save; why_new=no test saved a note through this hook; seam=none; no_claim=none beyond protects
    test('says the note was saved only after the server confirmed it, and drops the draft', async () => {
      // Arrange
      const onSave = vi.fn().mockResolvedValue(undefined)
      const { result, store } = renderNoteDialog(onSave)
      act(() => {
        result.current.handleNoteChange('a saved note')
      })

      // Act
      await act(async () => {
        await result.current.handleSave()
      })

      // Assert
      expect(onSave).toHaveBeenCalledWith('a saved note', [])
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
      expect(
        store.getState().draft.notes[toRepoCardId('card-1')],
      ).toBeUndefined()
      expect(toast.success).toHaveBeenCalledWith('Project info saved', {
        description: 'Note and links for laststance/gitbox have been saved.',
      })
    })

    // Value: protects=a save refused because the card is gone does not tell the user to open that card, and the typed text stays under the repository; fails_when=the toast still says "open the note again" or the draft is stored only under the card id; why_new=a new card of the same repository could not see a draft keyed by the old card; seam=none; no_claim=the server deciding the card is gone (mocked onSave)
    test('keeps the typed note under the repository when the card is gone', async () => {
      // Arrange
      const onSave = vi
        .fn()
        .mockRejectedValue(
          new ActionUserError('Card not found', 'CARD_NOT_FOUND'),
        )
      const { result, store } = renderNoteDialog(onSave)
      act(() => {
        result.current.handleNoteChange('typed after the card left')
      })

      // Act
      await act(async () => {
        await result.current.handleSave()
      })

      // Assert
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed after the card left')
      expect(toast.error).toHaveBeenCalledWith('Failed to save project info', {
        description:
          'Your text is kept. Add the repository again and open its note to save it.',
      })
    })

    // Value: protects=adding a repository again shows the note typed against its previous card; fails_when=the dialog reads the draft by card id, so a new card opens empty; why_new=drafts were keyed by the card; seam=none; no_claim=adding the repository (the store is seeded)
    test('opens a draft saved for the repository on a new card of that repository', () => {
      // Arrange
      const store = configureStore({ reducer: { draft: draftReducer } })
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: 'typed on the old card',
          links: [],
        }),
      )
      const { result } = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-2'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: '',
            initialLinks: [],
            savedAt: null,
            isOpen: true,
            onSave: vi.fn(),
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )

      // Act: the dialog initializes from the draft
      // Assert
      expect(result.current.note).toBe('typed on the old card')
    })

    // Value: protects=a second account on the same browser does not see the first account's unsaved note; fails_when=the draft is stored under owner/name alone; why_new=repository keys collide across accounts, while card ids did not; seam=none; no_claim=sign-out clearing localStorage
    test("does not open another account's draft for the same repository", () => {
      // Arrange
      const store = configureStore({ reducer: { draft: draftReducer } })
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: 'the other account typed this',
          links: [],
        }),
      )
      const { result } = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-2'),
            userId: 'user-2',
            repoKey: 'laststance/gitbox',
            initialNote: '',
            initialLinks: [],
            savedAt: null,
            isOpen: true,
            onSave: vi.fn(),
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )

      // Act: the dialog initializes from this account's draft
      // Assert
      expect(result.current.note).toBe('')
    })

    // Value: protects=an edit made while a save is still in flight is not thrown away when that save succeeds; fails_when=the answer deletes the repository's draft whatever its version; why_new=a successful save used to delete the draft by repository, so a newer edit of the same repository went with it; seam=none; no_claim=the server (mocked onSave)
    test('keeps an edit made while an earlier save is still in flight', async () => {
      // Arrange
      const save = Promise.withResolvers<void>()
      const onSave = vi.fn(async () => save.promise)
      const { result, store } = renderNoteDialog(onSave)
      act(() => {
        result.current.handleNoteChange('the note that was sent')
      })
      await act(async () => {
        void result.current.handleSave()
      })

      // Act: the note is opened again and edited before the server answers
      act(() => {
        result.current.handleNoteChange('typed while the save was in flight')
      })
      await act(async () => {
        save.resolve()
      })

      // Assert
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed while the save was in flight')
    })

    // Value: protects=opening a note and having the editor report that same note does not leave a draft, and returning to the saved note drops one; fails_when=the editor's first value (the saved note plus an id) is stored, so a note that was only opened comes back as a draft; why_new=the editor reports its first value as a change; seam=none; no_claim=Plate itself
    test('does not keep a draft when the editor reports the note that is already saved', () => {
      // Arrange
      const { result, store } = renderNoteDialog(vi.fn(async () => undefined))
      const echoedSavedNote = JSON.stringify([
        { id: 'n1', type: 'p', children: [{ text: 'old note' }] },
      ])
      act(() => {
        result.current.handleNoteChange('typed for a moment')
      })

      // Act: the editor reports the saved note, ids included
      act(() => {
        result.current.handleNoteChange(echoedSavedNote)
      })

      // Assert
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
      expect(result.current.hasChanges).toBe(false)
    })

    // Value: protects=an empty note that was only opened does not stay in the draft store as the empty document; fails_when=the dialog keeps the editor's empty paragraph, so the next open shows that draft instead of a note saved later; why_new=opening an empty note on 2026-10-12 left a draft of the empty document; seam=none; no_claim=localStorage (the store is the one the middleware persists)
    test('drops a draft that is only the empty document', () => {
      // Arrange
      const store = configureStore({ reducer: { draft: draftReducer } })
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: JSON.stringify([
            { id: 'n1', type: 'p', children: [{ text: '' }] },
          ]),
          links: [],
        }),
      )
      const { result } = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-1'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: '',
            initialLinks: [],
            savedAt: null,
            isOpen: true,
            onSave: vi.fn(async () => undefined),
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )

      // Act: the dialog opens on that draft
      // Assert
      expect(result.current.note).toBe('')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
    })

    // Value: protects=a note saved later from another browser is what this browser shows, not the draft it typed before that save; fails_when=the dialog still starts from the draft whenever one exists, and Save writes the old draft over the newer note; why_new=the dialog used draft?.content ?? initialNote; seam=none; no_claim=the other browser
    test('opens the saved note when the draft is older than that save', () => {
      // Arrange
      const store = configureStore({ reducer: { draft: draftReducer } })
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: 'typed before the other browser saved',
          links: [],
        }),
      )
      const { result } = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-1'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: 'saved later from the other browser',
            initialLinks: [],
            savedAt: '2099-01-01T00:00:00.000Z',
            isOpen: true,
            onSave: vi.fn(async () => undefined),
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )

      // Act: the dialog opens
      // Assert
      expect(result.current.note).toBe('saved later from the other browser')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
    })

    // Value: protects=text typed after the note was saved is still what the dialog opens; fails_when=any saved note wins, so a newer draft is thrown away; why_new=the dialog now compares the draft's time with the save; seam=none; no_claim=the clock of the other browser
    test('opens a draft that was typed after the note was saved', () => {
      // Arrange
      const store = configureStore({ reducer: { draft: draftReducer } })
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: 'typed after the save',
          links: [],
        }),
      )
      const { result } = renderHook(
        () =>
          useNoteModalDraft({
            cardId: toRepoCardId('card-1'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: 'the saved note',
            initialLinks: [],
            savedAt: '2020-01-01T00:00:00.000Z',
            isOpen: true,
            onSave: vi.fn(async () => undefined),
            onClose: vi.fn(),
            cardTitle: 'laststance/gitbox',
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )

      // Act: the dialog opens
      // Assert
      expect(result.current.note).toBe('typed after the save')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed after the save')
    })
  })

  describe('a draft when the repository was saved elsewhere', () => {
    /** What the server sends when the dialog opens. */
    interface Saved {
      note: string
      links?: ProjectLink[]
      savedAt: string
    }

    /** One browser: the store outlives the dialog, as localStorage does. */
    function createBrowser() {
      const store = configureStore({ reducer: { draft: draftReducer } })
      const openNote = ({ note, links = [], savedAt }: Saved) =>
        renderHook(
          () =>
            useNoteModalDraft({
              cardId: toRepoCardId('card-1'),
              userId: 'user-1',
              repoKey: 'laststance/gitbox',
              initialNote: note,
              initialLinks: links,
              savedAt,
              isOpen: true,
              onSave: vi.fn(async () => undefined),
              onClose: vi.fn(),
              cardTitle: 'laststance/gitbox',
            }),
          {
            wrapper: ({ children }: { children: ReactNode }) => (
              <Provider store={store}>{children}</Provider>
            ),
          },
        )
      return { openNote, store }
    }

    const DOCS: ProjectLink = { type: 'docs', url: 'https://docs.example' }
    const SENTRY: ProjectLink = {
      type: 'sentry',
      url: 'https://sentry.example',
    }
    /** Before anything the tests type, and after it. */
    const BEFORE = '2020-01-01T00:00:00.000Z'
    const LATER = '2099-01-01T00:00:00.000Z'

    // Value: protects=typed text that was not saved outlives a comment, a v1
    //   plan press or a write of an agent on the same repository (#350);
    //   fails_when=the draft is compared with the time of the row alone;
    //   why_new=the tests above change the note itself; seam=none; no_claim=the
    //   writers (the note comes back unchanged with a later time)
    test('opens the typed text after the comment or the v1 plan of the repository was saved', () => {
      // Arrange
      const { openNote, store } = createBrowser()
      const first = openNote({ note: 'the saved note', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed and closed without Save')
      })
      first.unmount()

      // Act: the row was written since, the note in it was not
      const second = openNote({ note: 'the saved note', savedAt: LATER })

      // Assert
      expect(second.result.current.note).toBe('typed and closed without Save')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed and closed without Save')
    })

    test('shows the typed text with the link an agent added since, so Save keeps both', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: '', links: [DOCS], savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed text')
      })
      first.unmount()

      // Act
      const second = openNote({
        note: '',
        links: [DOCS, SENTRY],
        savedAt: LATER,
      })

      // Assert
      expect(second.result.current.note).toBe('typed text')
      expect(second.result.current.links).toEqual([DOCS, SENTRY])
    })

    test.each([
      {
        start: 'a note',
        before: 'the saved note',
        typed: 'the saved note, and more',
        after:
          '[{"type":"p","children":[{"text":"the saved note"}]},{"type":"p","children":[{"text":"v1 is live."}]}]',
      },
      {
        start: 'an empty note',
        before: '',
        typed: 'the saved note, and more',
        after: '[{"type":"p","children":[{"text":"v1 is live."}]}]',
      },
    ])(
      'shows the typed text and after it the line an agent added to $start since, so Save keeps both',
      ({ before, typed, after }) => {
        // Arrange
        const { openNote } = createBrowser()
        const first = openNote({ note: before, savedAt: BEFORE })
        act(() => {
          first.result.current.handleNoteChange(typed)
        })
        first.unmount()

        // Act: the dialog is opened twice, and closed without Save between
        openNote({ note: after, savedAt: LATER }).unmount()
        const third = openNote({ note: after, savedAt: LATER })

        // Assert
        expect(JSON.parse(third.result.current.note)).toEqual([
          { type: 'p', children: [{ text: 'the saved note, and more' }] },
          { type: 'p', children: [{ text: 'v1 is live.' }] },
        ])
        expect(third.result.current.hasChanges).toBe(true)
      },
    )

    test('keeps a line deleted that the user deleted, when an agent added another one since', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: 'stays\ngoes', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('stays')
      })
      first.unmount()

      // Act
      const second = openNote({
        note: 'stays\ngoes\nv1 is live.',
        savedAt: LATER,
      })

      // Assert
      expect(JSON.parse(second.result.current.note)).toEqual([
        { type: 'p', children: [{ text: 'stays' }] },
        { type: 'p', children: [{ text: 'v1 is live.' }] },
      ])
    })

    test('shows a line once that was typed here and saved in another tab, before what an agent added', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: 'one', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('one\ntwo\nthree')
      })
      first.unmount()

      // Act
      const second = openNote({ note: 'one\ntwo\nv1 is live.', savedAt: LATER })

      // Assert
      expect(JSON.parse(second.result.current.note)).toEqual([
        { type: 'p', children: [{ text: 'one' }] },
        { type: 'p', children: [{ text: 'two' }] },
        { type: 'p', children: [{ text: 'three' }] },
        { type: 'p', children: [{ text: 'v1 is live.' }] },
      ])
    })

    test('keeps a link that was not saved when the saved note holds the typed text already', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: '', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed here')
      })
      act(() => {
        first.result.current.handleLinksChange([DOCS])
      })
      first.unmount()

      // Act: another tab saved the same text, and an agent added a line
      const second = openNote({
        note: 'typed here\nv1 is live.',
        savedAt: LATER,
      })

      // Assert
      expect(JSON.parse(second.result.current.note)).toEqual([
        { type: 'p', children: [{ text: 'typed here' }] },
        { type: 'p', children: [{ text: 'v1 is live.' }] },
      ])
      expect(second.result.current.links).toEqual([DOCS])
    })

    test('shows a link that was added and not saved with the note that was written since', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: 'old note', savedAt: BEFORE })
      act(() => {
        first.result.current.handleLinksChange([DOCS])
      })
      first.unmount()

      // Act
      const second = openNote({ note: 'new note', savedAt: LATER })

      // Assert
      expect(second.result.current.note).toBe('new note')
      expect(second.result.current.links).toEqual([DOCS])
    })

    test('keeps the links of the draft when they were changed here and elsewhere', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: '', links: [DOCS], savedAt: BEFORE })
      act(() => {
        first.result.current.handleLinksChange([])
      })
      first.unmount()

      // Act
      const second = openNote({
        note: '',
        links: [DOCS, SENTRY],
        savedAt: LATER,
      })

      // Assert
      expect(second.result.current.links).toEqual([])
    })

    test('shows the saved note when it was written after the typed text', () => {
      // Arrange
      const { openNote, store } = createBrowser()
      const first = openNote({ note: 'old note', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed here')
      })
      first.unmount()

      // Act
      const second = openNote({ note: 'written elsewhere', savedAt: LATER })

      // Assert
      expect(second.result.current.note).toBe('written elsewhere')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
    })

    test('keeps an edited link when the note itself was written elsewhere after the typed text', () => {
      // Arrange
      const { openNote } = createBrowser()
      const first = openNote({ note: 'old note', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed here')
      })
      act(() => {
        first.result.current.handleLinksChange([DOCS])
      })
      first.unmount()

      // Act
      const second = openNote({ note: 'written elsewhere', savedAt: LATER })

      // Assert
      expect(second.result.current.note).toBe('written elsewhere')
      expect(second.result.current.links).toEqual([DOCS])
    })

    test('shows the link an agent added when the draft holds a row without an address', () => {
      // Arrange: "Add URL" was pressed and nothing typed into the row
      const { openNote } = createBrowser()
      const first = openNote({ note: '', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('typed text')
      })
      act(() => {
        first.result.current.handleLinksChange([{ type: 'vercel', url: '' }])
      })
      first.unmount()

      // Act
      const second = openNote({ note: '', links: [SENTRY], savedAt: LATER })

      // Assert
      expect(second.result.current.note).toBe('typed text')
      expect(second.result.current.links).toEqual([SENTRY])
    })

    test('has no draft left when the typed text was saved elsewhere', () => {
      // Arrange
      const { openNote, store } = createBrowser()
      const first = openNote({ note: 'old note', savedAt: BEFORE })
      act(() => {
        first.result.current.handleNoteChange('the same words')
      })
      first.unmount()

      // Act
      const second = openNote({ note: 'the same words', savedAt: LATER })

      // Assert
      expect(second.result.current.hasChanges).toBe(false)
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox'],
      ).toBeUndefined()
    })
  })
})
