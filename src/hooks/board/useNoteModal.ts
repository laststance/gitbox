/**
 * useNoteModal Hook
 *
 * Manages NoteModal state including:
 * - Modal open/close state
 * - Note card ID and title
 * - Initial note content and links
 * - Save operation for note and links
 */

import * as Sentry from '@sentry/nextjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  getProjectInfo,
  upsertProjectInfo,
  type NoteSave,
  type ProjectInfoData,
  type ProjectLink,
} from '@/lib/actions/project-info'
import { ActionUserError } from '@/lib/actions/types'
import type { RepoCardForRedux } from '@/lib/models/domain'
import { readDraftsOfOtherTabs } from '@/lib/redux/store'
import type { RepoCardId } from '@/lib/types/brands'
import type { RepoIdentifier } from '@/lib/types/domain-primitives'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

import { draftToShow } from './useNoteModalDraft'

/** What the dialog has to know about a card. */
type NoteCard = Pick<
  RepoCardForRedux,
  'id' | 'title' | 'repoOwner' | 'repoName'
>

interface UseNoteModalParams {
  /** The cards whose note can be opened: those of a board, or of all boards */
  repoCards: readonly NoteCard[]
}

interface UseNoteModalReturn {
  /** Whether the modal is open */
  isOpen: boolean
  /** Currently selected card ID */
  cardId: RepoCardId | null
  /** Lowercase `owner/name` of the card that is open, for the note draft. */
  repoKey: RepoIdentifier | null
  /** Card title for display */
  cardTitle: string
  /** Initial note content */
  initialNote: string
  /** Initial links from database */
  initialLinks: ProjectLink[]
  /** When the row of the repository was written. Null when nothing is saved. */
  savedAt: string | null
  /**
   * Open modal for a specific card. Resolves with what was read, and with
   * nothing when the dialog did not open.
   */
  open: (cardId: RepoCardId) => Promise<ProjectInfoData | null | undefined>
  /** Close modal and reset state */
  close: () => void
  /**
   * Save note and links to database. Resolves with what became of them, `null`
   * when no card is open. When the note was changed elsewhere, `initialNote`
   * and `initialLinks` are the stored ones from then on, and the next save
   * starts from them.
   */
  save: (
    note: string,
    links: ProjectLink[],
  ) => Promise<(NoteSave & { savedAt: number }) | null>
}

/**
 * Hook for managing NoteModal state. Called by {@link BoardPageClient}, and by
 * {@link useRepositoryNote} for the cards of all boards.
 *
 * @param params - Hook parameters including repoCards for title lookup
 * @returns State and action handlers for note modal
 *
 * @example
 * const noteModal = useNoteModal({ repoCards })
 *
 * // Open modal
 * <button onClick={() => noteModal.open(cardId)}>Add Note</button>
 *
 * // Render modal
 * {noteModal.cardId && (
 *   <NoteModal
 *     isOpen={noteModal.isOpen}
 *     onClose={noteModal.close}
 *     onSave={noteModal.save}
 *     cardId={noteModal.cardId}
 *     initialNote={noteModal.initialNote}
 *     initialLinks={noteModal.initialLinks}
 *     cardTitle={noteModal.cardTitle}
 *   />
 * )}
 */
export function useNoteModal({
  repoCards,
}: UseNoteModalParams): UseNoteModalReturn {
  const [isOpen, setIsOpen] = useState(false)
  const [cardId, setCardId] = useState<RepoCardId | null>(null)
  const [repoKey, setRepoKey] = useState<RepoIdentifier | null>(null)
  const [cardTitle, setCardTitle] = useState('')
  const [initialNote, setInitialNote] = useState('')
  const [initialLinks, setInitialLinks] = useState<ProjectLink[]>([])
  const [savedAt, setSavedAt] = useState<string | null>(null)
  // Counts what open() was asked for. An answer to an earlier request is
  // dropped, so a slow read cannot open its card over the one asked for later,
  // nor an older note of the same card.
  const openRequestRef = useRef(0)
  // Nor over the dialog of the page the user went on to
  useEffect(
    () => (): void => {
      openRequestRef.current += 1
    },
    [],
  )

  /**
   * Open NoteModal for a card
   * Fetches current note and links from Supabase. A failed read, refused or
   * lost on the way, shows a toast and leaves the modal closed, holding no
   * card. An answer for a card opened earlier is dropped.
   */
  const open = useCallback(
    async (targetCardId: RepoCardId) => {
      const card = repoCards.find((c) => c.id === targetCardId)
      if (!card) return
      openRequestRef.current += 1
      const request = openRequestRef.current

      let result: Awaited<ReturnType<typeof getProjectInfo>>
      try {
        result = await getProjectInfo(targetCardId)
      } catch (error) {
        // A newer open owns the dialog. This answer is for the card before it.
        if (openRequestRef.current !== request) return
        // The request never got an answer (offline, a deploy in between):
        // the menu that called open() has nobody to tell, so tell the user
        Sentry.captureException(error, {
          extra: { context: 'useNoteModal.open', cardId: targetCardId },
        })
        toast.error('Failed to load project info', {
          description: 'Please try again.',
        })
        return
      }
      if (openRequestRef.current !== request) return
      // An empty editor over a note that could not be read would let a save
      // overwrite the note with nothing: say so and stay closed
      if (!result.success) {
        toast.error('Failed to load project info', {
          description: result.error,
        })
        return
      }

      const cardRepoKey = toRepoIdentifier(card.repoOwner, card.repoName)
      const note = result.data?.note || ''
      const links = result.data?.links || []
      const updatedAt = result.data?.updatedAt ?? null
      readDraftsOfOtherTabs(
        cardRepoKey,
        (draft) => draftToShow(draft, note, links, updatedAt) === null,
      )
      setCardId(targetCardId)
      setRepoKey(cardRepoKey)
      setCardTitle(card.title)
      setInitialNote(note)
      setInitialLinks(links)
      setSavedAt(updatedAt)
      setIsOpen(true)
      return result.data
    },
    [repoCards],
  )

  /**
   * Close NoteModal and reset state. A note that is still being read is not
   * opened any more.
   */
  const close = useCallback(() => {
    openRequestRef.current += 1
    setIsOpen(false)
    setCardId(null)
    setRepoKey(null)
    setCardTitle('')
    setInitialNote('')
    setInitialLinks([])
    setSavedAt(null)
  }, [])

  /**
   * Save note and links to Supabase, with those the dialog started from.
   * Called by NoteModal, which stays open until the answer and reports it.
   * @throws Error with the server's message when the save is refused
   */
  const save = useCallback(
    async (note: string, links: ProjectLink[]) => {
      if (!cardId) return null

      const request = openRequestRef.current
      const result = await upsertProjectInfo(
        cardId,
        { note, links },
        { note: initialNote, links: initialLinks },
      )
      // A refused save has to reach the caller as an error, or the draft is
      // deleted with the typed text in it
      if (!result.success) {
        throw new ActionUserError(result.error, result.errorCode)
      }
      // Not after the dialog was closed or opened for another card
      if (
        result.data.outcome === 'changed' &&
        openRequestRef.current === request
      ) {
        setInitialNote(result.data.note)
        setInitialLinks(result.data.links)
      }
      return result.data
    },
    [cardId, initialNote, initialLinks],
  )

  return {
    isOpen,
    cardId,
    repoKey,
    cardTitle,
    initialNote,
    initialLinks,
    savedAt,
    open,
    close,
    save,
  }
}
