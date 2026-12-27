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
import { useState, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import type { ProjectLink } from '@/components/ui/editable-url-item'
import { useNoteModalDraft } from '@/hooks/board/useNoteModalDraft'
import type { NoteSave } from '@/lib/actions/project-info'
import { ActionUserError } from '@/lib/actions/types'
import draftReducer, { updateDraftNote } from '@/lib/redux/slices/draftSlice'
import { toRepoCardId } from '@/lib/types/brands'
import type { NoteAndLinks } from '@/lib/utils/merge-note-edits'

/** What the server makes of a save. */
type Answer = Parameters<typeof useNoteModalDraft>[0]['onSave']

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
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
     * Renders the hook for an open note dialog, with its own store, on top of
     * a stand-in for {@link useNoteModal}: a note that was changed elsewhere
     * becomes the one the dialog starts from.
     * @param answer - What the server makes of each save.
     * @returns The hook's result, the store, and what the spies saw.
     * @example
     * renderNoteDialog(async () => undefined).store.getState().draft
     */
    function renderNoteDialog(answer: Answer) {
      const store = configureStore({ reducer: { draft: draftReducer } })
      const onSave = vi.fn(answer)
      const onClose = vi.fn()
      const hook = renderHook(
        ({ isOpen }) => {
          const [saved, setSaved] = useState<NoteAndLinks>({
            note: 'old note',
            links: [],
          })
          return useNoteModalDraft({
            cardId: toRepoCardId('card-1'),
            userId: 'user-1',
            repoKey: 'laststance/gitbox',
            initialNote: saved.note,
            initialLinks: saved.links,
            savedAt: null,
            isOpen,
            onSave: async (note, links) => {
              const save = await onSave(note, links)
              if (save?.outcome === 'changed') setSaved(save)
              return save
            },
            onClose,
            cardTitle: 'laststance/gitbox',
          })
        },
        {
          initialProps: { isOpen: true },
          wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store}>{children}</Provider>
          ),
        },
      )
      const setIsOpen = (isOpen: boolean): void => hook.rerender({ isOpen })
      const readDraft = () =>
        store.getState().draft.notes['user-1/laststance/gitbox']
      /** Types a note and presses Save. */
      const typeAndSave = async (text: string): Promise<void> => {
        act(() => hook.result.current.handleNoteChange(text))
        await act(async () => {
          await hook.result.current.handleSave()
        })
      }
      return { ...hook, setIsOpen, readDraft, typeAndSave, onSave, onClose }
    }

    /** The server stores what it gets. */
    const storeIt: Answer = async (note, links) => ({
      outcome: 'stored',
      note,
      links,
    })

    test('closes and says the note was saved only after the server stored it, and drops the draft', async () => {
      // Arrange
      const answer = Promise.withResolvers<void>()
      const dialog = renderNoteDialog(async (note, links) => {
        await answer.promise
        return { outcome: 'stored', note, links }
      })
      act(() => dialog.result.current.handleNoteChange('a saved note'))

      // Act 1: the answer is on its way
      act(() => {
        void dialog.result.current.handleSave()
      })

      // Assert 1
      expect(dialog.result.current.isSaving).toBe(true)
      expect(dialog.onClose).not.toHaveBeenCalled()
      expect(dialog.readDraft()?.content).toBe('a saved note')

      // Act 2
      await act(async () => answer.resolve())

      // Assert 2
      expect(dialog.onSave).toHaveBeenCalledWith('a saved note', [])
      expect(dialog.onClose).toHaveBeenCalledTimes(1)
      expect(dialog.readDraft()).toBeUndefined()
      expect(toast.success).toHaveBeenCalledWith('Project info saved', {
        description: 'Note and links for laststance/gitbox have been saved.',
      })
    })

    test('tells that text an agent added meanwhile is in the saved note', async () => {
      // Arrange
      const dialog = renderNoteDialog(async (note, links) => ({
        outcome: 'stored',
        note: `${note}\nv1 is live.`,
        links,
      }))

      // Act
      await dialog.typeAndSave('typed')

      // Assert
      expect(toast.success).toHaveBeenCalledWith('Project info saved', {
        description:
          'What was changed in the note or the links of laststance/gitbox elsewhere meanwhile is kept.',
      })
    })

    test('tells that a link that was added elsewhere is in the saved links', async () => {
      // Arrange
      const sentry = { type: 'sentry', url: 'https://sentry.example.com' }
      const dialog = renderNoteDialog(async (note) => ({
        outcome: 'stored',
        note,
        links: [sentry],
      }))

      // Act
      await dialog.typeAndSave('typed')

      // Assert
      expect(toast.success).toHaveBeenCalledWith('Project info saved', {
        description:
          'What was changed in the note or the links of laststance/gitbox elsewhere meanwhile is kept.',
      })
    })

    test('stays open with the typed text when the note was changed elsewhere, and shows either version', async () => {
      // Arrange
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [],
      }))

      // Act 1
      await dialog.typeAndSave('typed here')

      // Assert 1
      expect(dialog.onClose).not.toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      expect(dialog.result.current).toMatchObject({
        note: 'typed here',
        shownVersion: 'typed',
        isSaving: false,
        problem: null,
      })

      // Act 2: the editor reports the text it was given, as Plate does
      act(() => dialog.result.current.handleSwapVersions())
      act(() =>
        dialog.result.current.handleNoteChange(dialog.result.current.note),
      )

      // Assert 2: only looked at, so the draft is still the typed text
      expect(dialog.result.current).toMatchObject({
        note: 'written in another tab',
        shownVersion: 'saved',
      })
      expect(dialog.readDraft()?.content).toBe('typed here')

      // Act 3
      act(() => dialog.result.current.handleSwapVersions())

      // Assert 3
      expect(dialog.result.current).toMatchObject({
        note: 'typed here',
        shownVersion: 'typed',
      })
    })

    test('a text that is not saved because of a change elsewhere stays as old as it was', async () => {
      // Arrange
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [],
      }))
      act(() => dialog.result.current.handleNoteChange('typed here'))
      const typedAt = dialog.readDraft()?.lastModified

      // Act
      await act(async () => {
        await dialog.result.current.handleSave()
      })

      // Assert: as a newer one it would replace the draft of another tab
      expect(dialog.result.current.shownVersion).toBe('typed')
      expect(typedAt).toBeTypeOf('number')
      expect(dialog.readDraft()?.lastModified).toBe(typedAt)
    })

    test('replaces the other version only when Save is pressed again', async () => {
      // Arrange
      let isFirst = true
      const dialog = renderNoteDialog(async (note, links) => {
        if (!isFirst) return { outcome: 'stored', note, links }
        isFirst = false
        return { outcome: 'changed', note: 'written in another tab', links: [] }
      })
      await dialog.typeAndSave('typed here')

      // Act
      await act(async () => {
        await dialog.result.current.handleSave()
      })

      // Assert
      expect(dialog.onSave).toHaveBeenLastCalledWith('typed here', [])
      expect(dialog.onClose).toHaveBeenCalledTimes(1)
      expect(dialog.readDraft()).toBeUndefined()
    })

    test('asks again when the dialog is closed without a choice, also after more typing', async () => {
      // Arrange
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [],
      }))
      await dialog.typeAndSave('typed here')

      // Act
      act(() => dialog.result.current.handleNoteChange('typed here, and more'))

      // Assert: the draft still says what the user started from
      expect(dialog.readDraft()).toMatchObject({
        content: 'typed here, and more',
        base: { note: 'old note', links: [] },
      })
    })

    test('keeps the link of the user and the one that was saved elsewhere', async () => {
      // Arrange
      const docs = { type: 'docs', url: 'https://docs.example.com' }
      const sentry = { type: 'sentry', url: 'https://sentry.example.com' }
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [sentry],
      }))
      act(() => dialog.result.current.handleLinksChange([docs]))

      // Act
      await dialog.typeAndSave('typed here')

      // Assert: the draft knows them too, when the dialog is closed now
      expect(dialog.result.current.links).toEqual([sentry, docs])
      expect(dialog.readDraft()).toMatchObject({
        content: 'typed here',
        links: [sentry, docs],
        base: { note: 'old note', links: [sentry] },
      })
    })

    test('keeps a text on the screen and in the draft that is too long to save, and says by how much', () => {
      // Arrange
      const dialog = renderNoteDialog(storeIt)

      // Act
      act(() => dialog.result.current.handleNoteChange('x'.repeat(21234)))

      // Assert
      expect(dialog.result.current).toMatchObject({
        charCount: 21234,
        isFormValid: false,
        problem: 'The note is 1,234 characters too long. Shorten it to save.',
      })
      expect(dialog.readDraft()?.content).toHaveLength(21234)
    })

    test('drops the typed text only when Save is pressed on the saved version', async () => {
      // Arrange
      let isFirst = true
      const dialog = renderNoteDialog(async (note, links) => {
        if (!isFirst) return { outcome: 'stored', note, links }
        isFirst = false
        return { outcome: 'changed', note: 'written in another tab', links: [] }
      })
      await dialog.typeAndSave('typed here')
      act(() => dialog.result.current.handleSwapVersions())
      // The editor puts ids on the text it was given
      act(() =>
        dialog.result.current.handleNoteChange(
          '[{"id":"n1","type":"p","children":[{"text":"written in another tab"}]}]',
        ),
      )

      // Act
      await act(async () => {
        await dialog.result.current.handleSave()
      })

      // Assert: the saved note goes back as it came
      expect(dialog.onSave).toHaveBeenLastCalledWith(
        'written in another tab',
        [],
      )
      expect(dialog.onClose).toHaveBeenCalledTimes(1)
      expect(dialog.readDraft()).toBeUndefined()
    })

    test('offers the newest saved note when it changes again before the user has chosen', async () => {
      // Arrange
      const answers = ['written in another tab', 'written there once more']
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: answers.shift()!,
        links: [],
      }))
      await dialog.typeAndSave('typed here')

      // Act
      await act(async () => {
        await dialog.result.current.handleSave()
      })

      // Assert
      expect(dialog.result.current).toMatchObject({
        note: 'typed here',
        shownVersion: 'typed',
      })
      act(() => dialog.result.current.handleSwapVersions())
      expect(dialog.result.current.note).toBe('written there once more')
    })

    test('does not bring back a link that is removed while there are two versions', async () => {
      // Arrange: the link was saved elsewhere together with the other text
      const docs = { type: 'docs', url: 'https://docs.example.com' }
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [docs],
      }))
      await dialog.typeAndSave('typed here')
      expect(dialog.result.current.links).toEqual([docs])

      // Act
      act(() => dialog.result.current.handleLinksChange([]))

      // Assert: the draft takes the link as known, so opening it adds none
      expect(dialog.readDraft()).toMatchObject({
        links: [],
        base: { note: 'old note', links: [docs] },
      })
    })

    test.each([
      {
        failure: 'a refusal of the server',
        error: new Error('Failed to save project information'),
        inDialog:
          'Failed to save project information. Your text is still here: press Save to try again.',
        inToast:
          'Failed to save project information. Your text is kept: open the note again to save it.',
      },
      {
        failure: 'a request that broke off',
        error: 'connection lost',
        inDialog:
          'The save did not go through. Your text is still here: press Save to try again.',
        inToast:
          'The save did not go through. Your text is kept: open the note again to save it.',
      },
      {
        failure: 'a card that is gone',
        error: new ActionUserError('Card not found', 'CARD_NOT_FOUND'),
        inDialog:
          'The card is gone. Your text is kept: add the repository again and open its note to save it.',
        inToast:
          'Your text is kept. Add the repository again and open its note to save it.',
      },
    ])(
      'keeps the typed text after $failure, and says so where the user is',
      async ({ error, inDialog, inToast }) => {
        // Arrange
        const open = renderNoteDialog(async () => Promise.reject(error))
        const closed = renderNoteDialog(async () => Promise.reject(error))

        // Act: one dialog stays open, the other is closed while it saves
        await open.typeAndSave('typed before the failure')
        expect(toast.error).not.toHaveBeenCalled()
        act(() =>
          closed.result.current.handleNoteChange('typed before the failure'),
        )
        await act(async () => {
          const saving = closed.result.current.handleSave()
          closed.result.current.handleClose()
          await saving
        })

        // Assert
        expect(open.result.current.problem).toBe(inDialog)
        expect(open.onClose).not.toHaveBeenCalled()
        expect(open.readDraft()?.content).toBe('typed before the failure')
        expect(toast.error).toHaveBeenCalledWith(
          'Failed to save project info',
          {
            description: inToast,
          },
        )
        expect(closed.readDraft()?.content).toBe('typed before the failure')
      },
    )

    test('tells a user who closed the dialog that there is a choice to make', async () => {
      // Arrange
      const dialog = renderNoteDialog(async () => ({
        outcome: 'changed',
        note: 'written in another tab',
        links: [],
      }))
      act(() => dialog.result.current.handleNoteChange('typed here'))

      // Act: the page goes away, without a press on Cancel
      await act(async () => {
        const saving = dialog.result.current.handleSave()
        dialog.unmount()
        await saving
      })

      // Assert
      expect(toast.error).toHaveBeenCalledWith('Project info not saved', {
        description:
          'The note of laststance/gitbox was changed elsewhere meanwhile. Your text is kept: open the note again to choose.',
      })
      expect(dialog.readDraft()?.content).toBe('typed here')
    })

    test('takes the notice of a missing answer away when the answer is a choice', async () => {
      // Arrange
      vi.useFakeTimers()
      const answer = Promise.withResolvers<void>()
      const dialog = renderNoteDialog(async () => {
        await answer.promise
        return { outcome: 'changed', note: 'written in another tab', links: [] }
      })
      act(() => dialog.result.current.handleNoteChange('typed'))
      act(() => {
        void dialog.result.current.handleSave()
      })
      act(() => vi.advanceTimersByTime(15_000))

      // Act
      await act(async () => answer.resolve())
      vi.useRealTimers()

      // Assert
      expect(dialog.result.current).toMatchObject({
        problem: null,
        shownVersion: 'typed',
      })
    })

    test('says so when the server does not answer, and still takes the late answer', async () => {
      // Arrange
      vi.useFakeTimers()
      const answer = Promise.withResolvers<void>()
      const dialog = renderNoteDialog(async (note, links) => {
        await answer.promise
        return { outcome: 'stored', note, links }
      })
      act(() => dialog.result.current.handleNoteChange('typed'))
      act(() => {
        void dialog.result.current.handleSave()
      })

      // Act 1
      act(() => vi.advanceTimersByTime(15_000))

      // Assert 1
      expect(dialog.result.current.problem).toBe(
        'The server has not answered yet. Your text is kept: wait, or reload the page and open the note again.',
      )

      // Act 2
      await act(async () => answer.resolve())
      vi.useRealTimers()

      // Assert 2
      expect(dialog.onClose).toHaveBeenCalledTimes(1)
      expect(dialog.readDraft()).toBeUndefined()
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

    test.each<{ outcome: NoteSave['outcome'] }>([
      { outcome: 'stored' },
      { outcome: 'changed' },
    ])(
      'the answer "$outcome" to a save leaves alone a dialog that was opened after it',
      async ({ outcome }) => {
        // Arrange: Save, Cancel, and the note is opened again
        const answer = Promise.withResolvers<void>()
        const dialog = renderNoteDialog(async (_note, links) => {
          await answer.promise
          return { outcome, note: 'written in another tab', links }
        })
        act(() =>
          dialog.result.current.handleNoteChange('the note that was sent'),
        )
        act(() => {
          void dialog.result.current.handleSave()
        })
        act(() => dialog.result.current.handleClose())
        dialog.setIsOpen(false)
        dialog.setIsOpen(true)

        // Act
        act(() =>
          dialog.result.current.handleNoteChange('typed while it was sent'),
        )
        await act(async () => answer.resolve())

        // Assert
        expect(dialog.result.current).toMatchObject({
          note: 'typed while it was sent',
          isSaving: false,
          shownVersion: null,
          problem: null,
        })
        // Once, by the press on Cancel
        expect(dialog.onClose).toHaveBeenCalledTimes(1)
        expect(dialog.readDraft()?.content).toBe('typed while it was sent')
      },
    )

    // Value: protects=opening a note and having the editor report that same note does not leave a draft, and returning to the saved note drops one; fails_when=the editor's first value (the saved note plus an id) is stored, so a note that was only opened comes back as a draft; why_new=the editor reports its first value as a change; seam=none; no_claim=Plate itself
    test('does not keep a draft when the editor reports the note that is already saved', () => {
      // Arrange
      const { result, readDraft } = renderNoteDialog(storeIt)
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
      expect(readDraft()).toBeUndefined()
      expect(result.current.hasChanges).toBe(false)
    })

    // Value: protects=an empty note that was only opened does not stay in the draft store as the empty document; fails_when=the dialog keeps the editor's empty paragraph, so the next open shows that draft instead of a note saved later; why_new=opening an empty note on 2026-10-12 left a draft of the empty document; seam=none; no_claim=localStorage (the store is the one the middleware persists)
    test('a letter that is typed and taken back at once leaves no draft', () => {
      // Arrange: with a new row that has no address
      const { result, readDraft } = renderNoteDialog(storeIt)

      // Act: both before React has drawn the first one
      act(() => {
        const { handleNoteChange, handleLinksChange } = result.current
        handleLinksChange([{ type: 'docs', url: '' }])
        handleNoteChange('old notex')
        handleNoteChange('old note')
      })

      // Assert
      expect(result.current.note).toBe('old note')
      expect(readDraft()).toBeUndefined()
    })

    test('a text and a link that are changed at once are both in the draft', () => {
      // Arrange
      const { result, readDraft } = renderNoteDialog(storeIt)
      const docs: ProjectLink = { type: 'docs', url: 'https://docs.example' }

      // Act + Assert: the link takes the newest text along, and the other way
      // around
      act(() => {
        const { handleNoteChange, handleLinksChange } = result.current
        handleNoteChange('typed here')
        handleLinksChange([docs])
        expect(readDraft()).toMatchObject({
          content: 'typed here',
          links: [docs],
        })
        handleNoteChange('typed here too')
        expect(readDraft()).toMatchObject({
          content: 'typed here too',
          links: [docs],
        })
      })
    })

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

    test('a draft that is opened and not edited stays as old as it was', () => {
      // Arrange: with an address that was never typed, which the dialog leaves
      // out, and a link an agent added since
      const { openNote, store } = createBrowser()
      store.dispatch(
        updateDraftNote({
          repoKey: 'user-1/laststance/gitbox',
          content: 'typed here',
          links: [{ type: 'docs', url: '' }],
          base: { note: 'the saved note', links: [] },
        }),
      )
      const before = store.getState().draft.notes['user-1/laststance/gitbox']
      const { result } = openNote({
        note: 'the saved note',
        links: [SENTRY],
        savedAt: LATER,
      })

      // Act: the editor reports the text it was given, ids included. Escape in
      // an address reports it as it was, and "Add URL" makes an empty row
      act(() =>
        result.current.handleNoteChange(
          JSON.stringify([
            { id: 'n1', type: 'p', children: [{ text: 'typed here' }] },
          ]),
        ),
      )
      act(() => result.current.handleLinksChange([{ ...SENTRY }]))
      act(() =>
        result.current.handleLinksChange([
          { ...SENTRY },
          { type: 'docs', url: '' },
        ]),
      )

      // Assert: as a newer one it would replace the draft of another tab
      expect(result.current.links).toEqual([SENTRY, { type: 'docs', url: '' }])
      expect(store.getState().draft.notes['user-1/laststance/gitbox']).toBe(
        before,
      )
    })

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

    test('leaves a link away that the user removed, and shows the one that was added elsewhere', () => {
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
      expect(second.result.current.links).toEqual([SENTRY])
    })

    test('opens the typed text and offers the saved note when both were rewritten, whichever is later', () => {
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
      expect(second.result.current).toMatchObject({
        note: 'typed here',
        shownVersion: 'typed',
      })
      act(() => second.result.current.handleSwapVersions())
      expect(second.result.current.note).toBe('written elsewhere')
      expect(
        store.getState().draft.notes['user-1/laststance/gitbox']?.content,
      ).toBe('typed here')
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
