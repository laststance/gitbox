/**
 * useRepositoryNote Hook
 *
 * Opens the note dialog of the board for a card of any board, and shows what
 * it saves on the page at once.
 */

import { nanoid } from '@reduxjs/toolkit'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import type { NoteModal } from '@/components/Modals/NoteModal'
import { useNoteModal } from '@/hooks/board/useNoteModal'
import type { ProjectLink } from '@/lib/actions/project-info'
import { getUserPresets } from '@/lib/actions/user-presets'
import { findPresetByValue } from '@/lib/constants/link-presets'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import {
  findRepositoryOfCard,
  type PortfolioCard,
  type PortfolioRepository,
} from '@/lib/portfolio/model'
import { toShownMemory } from '@/lib/portfolio/to-shown-memory'
import {
  portfolioSaveDropped,
  portfolioSaveStarted,
  portfolioSaveStored,
} from '@/lib/redux/slices/portfolioSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { toRepoCardId } from '@/lib/types/brands'
import { reloadPage } from '@/lib/utils/reload-page'
import { settleWithin } from '@/lib/utils/settle-within'

import { warnWhenOverdue } from './usePortfolio'

/**
 * The last save of each card. It settles when it was answered or broke off,
 * or after 15 seconds, and never rejects. Not in the page: a user can leave it and be back before
 * the answer. Of each card: one save without an answer holds up no other note.
 */
const lastSaves = new Map<string, Promise<unknown>>()

/** The saves without an answer, also after 15 seconds. Not in the page either. */
const waitingSaves = new Set<{ cardId: string }>()

/** A link type the user made: its value stands in a link, its label is shown. */
export interface CustomLinkType {
  value: string
  label: string
}

interface UseRepositoryNoteParams {
  /** The repositories as the server sent them: the same array until it sends the page again. */
  repositories: readonly PortfolioRepository[]
  /** Cards whose repository GitHub does not return. Their note can be edited too. */
  cardsWithoutRepository: readonly PortfolioCard[]
  /** The link types the user had made when the page was loaded. */
  customLinkTypes: readonly CustomLinkType[]
  /** The signed-in account: a draft is kept for it alone. */
  userId: string
  /** When the server began to read the page's data. */
  loadedAt: number
}

interface UseRepositoryNoteReturn {
  /** Reads the note of a card and opens the dialog. Changes with the page's data only. */
  openNote: (cardId: string) => void
  /** Forgets a note that is still being read: the user went on. Never changes. */
  cancelNote: () => void
  /** Props of {@link NoteModal} while a note is open, `null` otherwise. */
  noteDialog: Omit<Parameters<typeof NoteModal>[0], 'onReturnFocus'> | null
  /** With those made in the dialog since. */
  customLinkTypes: readonly CustomLinkType[]
}

/**
 * Edits the note and the links of a repository away from its board.
 *
 * The dialog reads the note each time it opens ({@link useNoteModal}), as on
 * the board. So a note that changed elsewhere is met there in the same way,
 * and a second edit starts from what the first one saved. The page itself
 * shows the text and the links through the slice `portfolio`, beside the
 * stages ({@link usePortfolio}): at once, and the old ones again after a
 * refusal.
 *
 * Called once by {@link ProjectCockpit}.
 *
 * @returns See {@link UseRepositoryNoteReturn}.
 * @example
 * const { openNote, noteDialog } = useRepositoryNote({ repositories, cardsWithoutRepository, customLinkTypes, userId, loadedAt })
 * openNote(repository.cards[0].id)
 * {noteDialog && <NoteModal {...noteDialog} onReturnFocus={focusOpener} />}
 */
export function useRepositoryNote({
  repositories,
  cardsWithoutRepository,
  customLinkTypes: loadedLinkTypes,
  userId,
  loadedAt,
}: UseRepositoryNoteParams): UseRepositoryNoteReturn {
  const dispatch = useAppDispatch()
  /** The link types read again since, with those made in the dialog. */
  const [rereadLinkTypes, setRereadLinkTypes] = useState<
    readonly CustomLinkType[]
  >([])
  const customLinkTypes = useMemo(
    () => [...loadedLinkTypes, ...rereadLinkTypes],
    [loadedLinkTypes, rereadLinkTypes],
  )
  /** Counts what was asked for, so a note that was not waited for stays shut. */
  const openRequestRef = useRef(0)
  // Nor on the page the user went on to
  useEffect(
    () => (): void => {
      openRequestRef.current += 1
    },
    [],
  )

  const repoCards = useMemo(
    () =>
      [
        ...repositories.flatMap(({ cards }) => cards),
        ...cardsWithoutRepository,
      ].map(({ id, owner, name }) => ({
        id: toRepoCardId(id),
        // As the card spells them: the draft on the board goes by the same name
        repoOwner: owner,
        repoName: name,
        title: `${owner}/${name}`,
      })),
    [repositories, cardsWithoutRepository],
  )
  const noteModal = useNoteModal({ repoCards })
  const { open, close, save } = noteModal

  const cancelNote = useCallback((): void => {
    openRequestRef.current += 1
    // An answer for a card that is not asked for any more is dropped
    close()
  }, [close])

  const openNote = useCallback(
    (cardId: string): void => {
      // The note asked for before this one must not open any more
      cancelNote()
      const request = openRequestRef.current
      const readNote = async (): Promise<void> => {
        try {
          // Before the dialog is drawn: a file that is missing would take the
          // whole page with it
          await import('@/components/Modals/NoteModal')
        } catch {
          toast.error('Failed to load the note editor', {
            description: 'Reload the page and open the note again.',
            duration: TOAST_WITH_ACTION_DURATION_MS,
            action: { label: 'Reload page', onClick: reloadPage },
          })
          return
        }
        // After the save before it. Next.js queues Server Actions, but a change
        // of the address (the details close) sends the waiting one at once
        await lastSaves.get(cardId)
        if (openRequestRef.current !== request) return
        // Asked before the read, which does not see what such a save writes
        const isSaveWaiting = [...waitingSaves].some(
          (waiting) => waiting.cardId === cardId,
        )
        const read = await open(toRepoCardId(cardId))
        const repository = findRepositoryOfCard(repositories, cardId)
        const savedAt = read?.updatedAt ? Date.parse(read.updatedAt) : 0
        // The page has it already, or shows what is on its way
        if (!read || !repository || isSaveWaiting || savedAt <= loadedAt) return
        // Written elsewhere since: the page shows it, also when the dialog is
        // closed without Save
        const shown = { saveId: nanoid(), change: toShownMemory(read) }
        dispatch(
          portfolioSaveStarted({ ...shown, repositoryIds: [repository.id] }),
        )
        dispatch(portfolioSaveStored({ ...shown, savedAt }))
      }
      void readNote()
    },
    [open, cancelNote, dispatch, loadedAt, repositories],
  )

  const saveNote = async (
    note: string,
    links: ProjectLink[],
  ): ReturnType<typeof save> => {
    const cardId = noteModal.cardId ?? ''
    const repository = findRepositoryOfCard(repositories, cardId)
    const saveId = nanoid()
    const change = toShownMemory({ note, links })
    dispatch(
      portfolioSaveStarted({
        saveId,
        // None for a card without a repository: the page shows no note of it
        repositoryIds: repository ? [repository.id] : [],
        change,
      }),
    )

    const lastSave = lastSaves.get(cardId) ?? Promise.resolve()
    const answer = lastSave.then(async () => save(note, links))
    // The next one goes on without it when no answer comes
    lastSaves.set(cardId, settleWithin(answer, SERVER_ANSWER_TIME_LIMIT_MS))
    void warnWhenOverdue(saveId, answer, 'upsertProjectInfo')
    let result: Awaited<ReturnType<typeof save>>
    const waiting = { cardId }
    waitingSaves.add(waiting)
    try {
      result = await answer
      dispatch(
        result
          ? portfolioSaveStored({
              saveId,
              // As it is stored: with text that was added elsewhere, or the
              // note of somebody else until the user has chosen in the dialog
              change: toShownMemory(result),
              savedAt: result.savedAt,
            })
          : portfolioSaveDropped(saveId),
      )
    } catch (error) {
      dispatch(portfolioSaveDropped(saveId))
      // The dialog tells the user, and keeps the text as a draft
      throw error
    } finally {
      waitingSaves.delete(waiting)
    }

    const isTypeKnown = ({ type }: ProjectLink): boolean =>
      findPresetByValue(type) !== undefined ||
      customLinkTypes.some(({ value }) => value === type)
    // One was made in the dialog. Not awaited: the note is saved by now
    if (!links.every(isTypeKnown)) void readCustomLinkTypes()
    return result
  }

  /** Brings the labels of the types made in the dialog. Without them the page shows the value. */
  const readCustomLinkTypes = async (): Promise<void> => {
    const presets = await getUserPresets().catch(() => null)
    if (presets?.success) setRereadLinkTypes(presets.data)
  }

  return {
    openNote,
    cancelNote,
    noteDialog:
      noteModal.cardId && noteModal.repoKey
        ? {
            isOpen: noteModal.isOpen,
            onClose: noteModal.close,
            onSave: saveNote,
            cardId: noteModal.cardId,
            repoKey: noteModal.repoKey,
            userId,
            initialNote: noteModal.initialNote,
            initialLinks: noteModal.initialLinks,
            savedAt: noteModal.savedAt,
            cardTitle: noteModal.cardTitle,
          }
        : null,
    customLinkTypes,
  }
}
