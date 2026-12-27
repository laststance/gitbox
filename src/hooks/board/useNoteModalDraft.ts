'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { type ProjectLink } from '@/components/ui/editable-url-item'
import { LINK_DELETED_TOAST_ID } from '@/hooks/ui/useEditableUrl'
import type { NoteSave } from '@/lib/actions/project-info'
import { ActionUserError } from '@/lib/actions/types'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import {
  deleteDraftNote,
  noteDraftKey,
  selectDraftNote,
  updateDraftNote,
} from '@/lib/redux/slices/draftSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import type { RepoCardId } from '@/lib/types/brands'
import type { RepoIdentifier } from '@/lib/types/domain-primitives'
import { cn } from '@/lib/utils'
import {
  linksAreTheSame,
  mergeNoteEdits,
  type NoteAndLinks,
} from '@/lib/utils/merge-note-edits'
import {
  getSlateTextLength,
  notesAreTheSame,
  parseSlateValue,
} from '@/lib/utils/slate-utils'

/** Two versions of the note, while the user has not chosen one. */
interface NoteConflict {
  /** The version that is not in the editor */
  otherNote: string
  /** The saved note the typed text started from. Neither of the two */
  baseNote: string
}

/** Maximum character limit for notes */
export const NOTE_MAX_LENGTH = 20000
/** Warning threshold for character count display */
export const NOTE_WARNING_THRESHOLD = 18000

interface UseNoteModalDraftParams {
  /** Card that is open. A draft from an older version is stored under this id. */
  cardId: RepoCardId
  /** The signed-in account. Drafts of two accounts stay apart in localStorage. */
  userId: string
  /**
   * Lowercase `owner/name`. The draft is kept here, so a new card of the same
   * repository finds the text after the old card is gone.
   */
  repoKey: RepoIdentifier
  /** Initial note value from Supabase */
  initialNote: string
  /** Initial links value from Supabase */
  initialLinks: ProjectLink[]
  /**
   * When the row of the repository was written (`projectinfo.updated_at`): the
   * note, or its comment or v1 plan. Null when nothing is saved.
   */
  savedAt: string | null
  /** Whether the modal is currently open */
  isOpen: boolean
  /**
   * Saves note and links, and says what became of them. When they were changed
   * elsewhere, `initialNote` and `initialLinks` are the stored ones afterwards
   */
  onSave: (
    note: string,
    links: ProjectLink[],
  ) => Promise<NoteSave | null | undefined>
  /** Callback when modal is closed */
  onClose: () => void
  /** Card title for toast display */
  cardTitle: string
}

interface UseNoteModalDraftReturn {
  /** Current note content (JSON string) */
  note: string
  /** Current links array */
  links: ProjectLink[]
  /** Whether save is in progress */
  isSaving: boolean
  /** Current character count */
  charCount: number
  /** CSS class for character count text */
  charCountClass: string
  /** Whether there are unsaved changes */
  hasChanges: boolean
  /** Whether the note is not too long. The dialog checks the links on Save */
  isFormValid: boolean
  /** Counts the times the editor has to start again with another text */
  editorVersion: number
  /** Counts the times the list of links has to start again with other links */
  linksVersion: number
  /**
   * The note was changed elsewhere and by the user. Which of the two the
   * editor shows, or `null` when there is nothing to choose
   */
  shownVersion: 'typed' | 'saved' | null
  /** What went wrong with the last save, or that it has no answer yet */
  problem: string | null
  /** Redux draft state (for timestamp display) */
  draft: ReturnType<ReturnType<typeof selectDraftNote>>
  /** Handle note change from PlateEditor */
  handleNoteChange: (value: string) => void
  /** Update links array (used by LinkManager) */
  handleLinksChange: (newLinks: ProjectLink[]) => void
  /** Handle save button click. Resolves with what the user has to do next. */
  handleSave: () => Promise<'nothing' | 'choose' | 'try again'>
  /** Shows the other one of two versions of the note */
  handleSwapVersions: () => void
  /** Handle modal close without saving */
  handleClose: () => void
}

/**
 * Hook for managing NoteModal draft persistence with Redux.
 *
 * Owns note and links state, syncs drafts to Redux/localStorage,
 * and handles save/close. The dialog stays open until the server has answered.
 * It closes when the note is stored. When the note was changed elsewhere, the
 * user chooses between the two versions; when the save failed, the text stays.
 * A dialog that was closed meanwhile gets the answer as a toast.
 *
 * @param params - Hook configuration
 * @returns State and handlers for NoteModal
 *
 * @example
 * const draft = useNoteModalDraft({
 *   cardId: card.id, // RepoCardId from RepoCardForRedux
 *   userId: board.user_id,
 *   repoKey: 'laststance/gitbox',
 *   initialNote: '',
 *   initialLinks: [],
 *   isOpen: true,
 *   onSave: async (note, links) => await saveProjectInfo(cardId, note, links),
 *   onClose: () => setIsOpen(false),
 *   cardTitle: 'laststance/gitbox',
 * })
 */
export function useNoteModalDraft({
  cardId,
  userId,
  repoKey,
  initialNote,
  initialLinks,
  savedAt,
  isOpen,
  onSave,
  onClose,
  cardTitle,
}: UseNoteModalDraftParams): UseNoteModalDraftReturn {
  const dispatch = useAppDispatch()
  const draftKey = noteDraftKey(userId, repoKey)
  const draft = useAppSelector(selectDraftNote(draftKey, cardId))

  const shownDraft = draftToShow(draft, initialNote, initialLinks, savedAt)
  const [note, setNote] = useState(shownDraft?.note ?? initialNote)
  const [links, setLinks] = useState<ProjectLink[]>(
    shownDraft?.links ?? initialLinks,
  )
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [editorVersion, setEditorVersion] = useState(0)
  const [linksVersion, setLinksVersion] = useState(0)
  const [conflict, setConflict] = useState(shownDraft?.conflict ?? null)
  const [isSavedShown, setIsSavedShown] = useState(false)
  // What the dialog shows by now. A second change can come before React has
  // drawn the first one, and `note` and `links` are the ones before both then
  const shownRef = useRef<NoteAndLinks>({ note, links })
  // Counts the times the dialog was closed. The answer to a save of an earlier
  // opening goes into a toast and leaves the dialog of today alone
  const closingsRef = useRef(0)

  // Track initialization to prevent re-init on every draft update
  const didInitRef = useRef(false)

  // Sync state when modal opens (not on every draft update).
  // Note: setNote/setLinks are this hook's own state — not "passing data to parents".
  /* eslint-disable react-you-might-not-need-an-effect/no-event-handler -- one-shot init on modal open is a valid effect, not a derived event handler */
  useEffect(() => {
    if (!isOpen) {
      didInitRef.current = false
      return
    }
    if (didInitRef.current) return
    didInitRef.current = true
    const opening = draftToShow(draft, initialNote, initialLinks, savedAt)
    shownRef.current = opening ?? { note: initialNote, links: initialLinks }
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state
    setNote(opening?.note ?? initialNote)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state
    setLinks(opening?.links ?? initialLinks)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state
    setConflict(opening?.conflict ?? null)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-adjust-state-on-prop-change
    setIsSavedShown(false)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-adjust-state-on-prop-change
    setProblem(null)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-adjust-state-on-prop-change
    setIsSaving(false)
    // The draft that lost (the empty document, or text older than the save)
    // must not be what Save writes the next time this note opens.
    if (draft && opening === null) {
      dispatch(deleteDraftNote({ repoKey: draftKey, legacyCardId: cardId }))
    }
  }, [
    isOpen,
    initialNote,
    initialLinks,
    savedAt,
    draft,
    dispatch,
    draftKey,
    cardId,
  ])
  /* eslint-enable react-you-might-not-need-an-effect/no-event-handler */

  /**
   * Calculate text length from the current note (JSON format).
   * Memoized to prevent recalculation on every render.
   */
  const charCount = useMemo(() => {
    try {
      const slateValue = parseSlateValue(note)
      return getSlateTextLength(slateValue)
    } catch {
      return 0
    }
  }, [note])

  /**
   * Stores a draft of text the user changed, and drops one that is the
   * note the server already has.
   *
   * The editor reports its first value as a change. That report is the
   * saved note (an empty paragraph, with an id), so storing it would leave
   * a draft of a note that was only opened.
   */
  const storeTypedDraft = useCallback(
    (editorContent: string, nextLinks: ProjectLink[]): void => {
      // The saved version is only looked at: the draft is the typed one
      const content =
        conflict && isSavedShown ? conflict.otherNote : editorContent
      if (conflict) {
        dispatch(
          updateDraftNote({
            repoKey: draftKey,
            legacyCardId: cardId,
            content,
            links: nextLinks,
            // Not the note of today: the user has not chosen yet, and is asked
            // again when the draft is opened. The links are merged already
            base: { note: conflict.baseNote, links: initialLinks },
          }),
        )
        return
      }
      if (
        notesAreTheSame(content, initialNote) &&
        // A row without an address is not a link yet
        linksAreTheSame(
          nextLinks.filter(({ url }) => url),
          initialLinks,
        )
      ) {
        dispatch(deleteDraftNote({ repoKey: draftKey, legacyCardId: cardId }))
        return
      }
      dispatch(
        updateDraftNote({
          repoKey: draftKey,
          legacyCardId: cardId,
          content,
          links: nextLinks,
          base: { note: initialNote, links: initialLinks },
        }),
      )
    },
    [
      cardId,
      conflict,
      dispatch,
      draftKey,
      initialLinks,
      initialNote,
      isSavedShown,
    ],
  )

  /**
   * Handle note change from PlateEditor.
   * Saves to Redux draft state for persistence, also a text that is too long
   * to be saved: it is on the screen, so it must not be lost.
   *
   * @param value - JSON string (Slate format) from PlateEditor
   */
  const handleNoteChange = useCallback(
    (value: string) => {
      const shown = shownRef.current
      shownRef.current = { ...shown, note: value }
      setNote(value)
      // The editor reports the text it was given, with ids of its own. That is
      // no edit: as a newer draft it would replace what another tab typed since
      if (!notesAreTheSame(value, shown.note)) {
        storeTypedDraft(value, shown.links)
      }
    },
    [storeTypedDraft],
  )

  /**
   * Handle links change from LinkManager.
   * Updates links state and syncs to Redux draft.
   *
   * @param newLinks - Updated links array
   */
  const handleLinksChange = useCallback(
    (newLinks: ProjectLink[]) => {
      const shown = shownRef.current
      shownRef.current = { ...shown, links: newLinks }
      setLinks(newLinks)
      // Escape in an address reports it as it was, and a new row is no link
      // yet: neither is an edit, as above
      const isEdited = !linksAreTheSame(
        newLinks.filter(({ url }) => url),
        shown.links.filter(({ url }) => url),
      )
      if (isEdited) storeTypedDraft(shown.note, newLinks)
    },
    [storeTypedDraft],
  )

  /**
   * Handle save button click.
   *
   * The draft stays until the server has stored the text, so the typed text is
   * there when the note is opened again, whatever becomes of the save.
   */
  const handleSave = useCallback(async () => {
    // "Undo" of a deleted link would change what is on its way
    toast.dismiss(LINK_DELETED_TOAST_ID)
    setIsSaving(true)
    setProblem(null)
    const closings = closingsRef.current
    const isStillOpen = (): boolean => closingsRef.current === closings

    // The saved version goes back as it came, without what the editor adds
    const noteToSave = isSavedShown ? initialNote : note
    const typedLinks = links.filter((link) => link.url)
    // The version Save is sending. An edit that lands while the save is in
    // flight stores a newer lastModified, and that draft has to stay.
    const savedVersion = draft?.lastModified ?? null
    // A second request would wait behind this one, so the wait goes on
    const answerIsLate = setTimeout(
      () => isStillOpen() && setProblem(NO_ANSWER_MESSAGE),
      SERVER_ANSWER_TIME_LIMIT_MS,
    )

    let save: NoteSave | null | undefined
    try {
      save = await onSave(noteToSave, typedLinks)
    } catch (error) {
      if (!isStillOpen()) {
        toast.error('Failed to save project info', {
          description: keptDraftMessage(error),
        })
        return 'nothing'
      }
      flushSync(() => {
        setIsSaving(false)
        setProblem(typedTextMessage(error))
      })
      return 'try again'
    } finally {
      clearTimeout(answerIsLate)
    }

    if (save?.outcome !== 'changed') {
      dispatch(
        deleteDraftNote({
          repoKey: draftKey,
          legacyCardId: cardId,
          savedVersion,
        }),
      )
      const isWithOthers = save
        ? !notesAreTheSame(save.note, noteToSave) ||
          !linksAreTheSame(save.links, typedLinks)
        : false
      toast.success('Project info saved', {
        description: isWithOthers
          ? `What was changed in the note or the links of ${cardTitle} elsewhere meanwhile is kept.`
          : `Note and links for ${cardTitle} have been saved.`,
      })
      if (isStillOpen()) {
        setIsSaving(false)
        onClose()
      }
      return 'nothing'
    }

    if (!isStillOpen()) {
      toast.error('Project info not saved', {
        description: `The note of ${cardTitle} was changed elsewhere meanwhile. Your text is kept: open the note again to choose.`,
      })
      return 'nothing'
    }
    const merged = mergeNoteEdits({
      base: { note: initialNote, links: initialLinks },
      typed: { note: noteToSave, links: typedLinks },
      saved: save,
    })
    const { note: savedNote, links: savedLinks } = save
    dispatch(
      updateDraftNote({
        repoKey: draftKey,
        legacyCardId: cardId,
        content: noteToSave,
        links: merged.links,
        // The links are merged. The note is not: the user is asked again
        base: { note: initialNote, links: savedLinks },
        // Nothing was typed: a newer text of another tab has to stay
        lastModified: savedVersion ?? undefined,
      }),
    )
    flushSync(() => {
      setIsSaving(false)
      // It can say by now that there is no answer
      setProblem(null)
      shownRef.current = { ...shownRef.current, links: merged.links }
      setLinks(merged.links)
      // An address that was being typed belongs to a row that can be gone
      setLinksVersion((version) => version + 1)
      setConflict({ otherNote: savedNote, baseNote: initialNote })
    })
    return 'choose'
  }, [
    note,
    links,
    initialNote,
    initialLinks,
    isSavedShown,
    onSave,
    onClose,
    cardId,
    cardTitle,
    dispatch,
    draft?.lastModified,
    draftKey,
  ])

  /**
   * Puts the other version of the note into the editor. Neither is lost: the
   * one that was there takes its place.
   */
  const handleSwapVersions = useCallback(() => {
    if (!conflict) return
    shownRef.current = { ...shownRef.current, note: conflict.otherNote }
    setNote(conflict.otherNote)
    setConflict({ ...conflict, otherNote: note })
    setIsSavedShown((isShown) => !isShown)
    setEditorVersion((version) => version + 1)
  }, [conflict, note])

  /**
   * Handle modal close without saving.
   * Draft is preserved in Redux for later.
   */
  const handleClose = useCallback(() => {
    closingsRef.current += 1
    onClose()
  }, [onClose])

  // The page can take the dialog away without a press on Cancel
  useEffect(
    () => (): void => {
      closingsRef.current += 1
    },
    [],
  )

  const charactersOver = charCount - NOTE_MAX_LENGTH
  const charCountClass = cn(
    'text-sm text-right',
    charactersOver > 0
      ? 'text-destructive font-medium'
      : charCount >= NOTE_WARNING_THRESHOLD
        ? NEAR_LIMIT_COUNTER_TEXT_CLASS
        : 'text-muted-foreground',
  )

  const isFormValid = charactersOver <= 0

  const hasChanges =
    !notesAreTheSame(note, initialNote) || !linksAreTheSame(links, initialLinks)

  return {
    note,
    links,
    isSaving,
    charCount,
    charCountClass,
    hasChanges,
    isFormValid,
    editorVersion,
    linksVersion,
    shownVersion: conflict ? (isSavedShown ? 'saved' : 'typed') : null,
    // Before a problem of the last save: this one is there now
    problem:
      charactersOver > 0
        ? `The note is ${charactersOver.toLocaleString('en-US')} characters too long. Shorten it to save.`
        : problem,
    draft,
    handleNoteChange,
    handleLinksChange,
    handleSave,
    handleSwapVersions,
    handleClose,
  }
}

/** Shown while a save has no answer for 15 seconds. */
const NO_ANSWER_MESSAGE =
  'The server has not answered yet. Your text is kept: wait, or reload the page and open the note again.'

/**
 * Says what to do after a save that failed while the dialog is open.
 *
 * @param error - What {@link useNoteModal}'s save threw.
 * @returns The sentences for the dialog.
 * @example
 * typedTextMessage(new Error('Failed to save project information'))
 * // => 'Failed to save project information. Your text is still here: press Save to try again.'
 */
function typedTextMessage(error: unknown): string {
  if (isCardGone(error)) {
    return 'The card is gone. Your text is kept: add the repository again and open its note to save it.'
  }
  return `${endWithFullStop(toSentence(error))} Your text is still here: press Save to try again.`
}

/** Whether a save was refused because nobody has the card any more. */
function isCardGone(error: unknown): boolean {
  return (
    error instanceof ActionUserError && error.errorCode === 'CARD_NOT_FOUND'
  )
}

/** The message of the server, or one for a request that broke off. */
function toSentence(error: unknown): string {
  return error instanceof Error ? error.message : 'The save did not go through'
}

/**
 * Says where the typed text went after a save that failed when the dialog was
 * closed already.
 *
 * A missing card cannot be opened again. The draft is under the repository,
 * so the toast says to add the repository and open its note. Any other
 * failure still says to open the note of the card that is on the board.
 * The client tells the two apart by {@link ActionUserError}'s code, never
 * by the message.
 *
 * @param error - What {@link useNoteModal}'s save threw.
 * @returns The toast description.
 * @example
 * keptDraftMessage(new ActionUserError('Card not found', 'CARD_NOT_FOUND'))
 * // => 'Your text is kept. Add the repository again and open its note to save it.'
 */
function keptDraftMessage(error: unknown): string {
  if (isCardGone(error)) {
    return 'Your text is kept. Add the repository again and open its note to save it.'
  }
  return `${endWithFullStop(toSentence(error))} Your text is kept: open the note again to save it.`
}

/**
 * Closes a server message with a full stop when it has no final punctuation.
 *
 * Server messages such as "Failed to save project information" end without
 * one, and the toast puts a sentence of its own after them.
 *
 * @param message - A message from the server or a fallback sentence.
 * @returns The message, ending in `.`, `!` or `?`.
 * @example
 * endWithFullStop('Card not found') // => 'Card not found.'
 * endWithFullStop('Please try again.') // => 'Please try again.'
 */
function endWithFullStop(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`
}

/**
 * The note and links the dialog should open instead of the saved ones, or
 * null when there is nothing the user typed and did not save.
 *
 * What the user did not change follows the server, and what was added to the
 * saved note comes after the typed text ({@link mergeNoteEdits}). When both
 * changed the note in another way, the typed text opens and the user chooses.
 * Only a draft of an older version, which does not know what it started from,
 * is judged by its time.
 *
 * Called by {@link useNoteModalDraft} when the dialog opens, and before that by
 * {@link useNoteModal}, to drop a draft that was saved in another tab.
 *
 * @param draft - The draft stored for this account and repository.
 * @param initialNote - The note the server sent.
 * @param initialLinks - The links the server sent.
 * @param savedAt - `projectinfo.updated_at`, or null when nothing is saved.
 * @returns The note and links to show, or null for the saved ones. `conflict`
 *   holds the saved note when the user has to choose, else it is null.
 */
export function draftToShow(
  draft: ReturnType<ReturnType<typeof selectDraftNote>>,
  initialNote: string,
  initialLinks: ProjectLink[],
  savedAt: string | null,
): (NoteAndLinks & { conflict: NoteConflict | null }) | null {
  if (!draft) return null
  const saved: NoteAndLinks = { note: initialNote, links: initialLinks }
  const typed: NoteAndLinks = {
    note: draft.content,
    // A row without an address is not a link yet; Save leaves it out
    links: draft.links.filter((link) => link.url),
  }

  let shown: NoteAndLinks = typed
  if (draft.base) {
    const merged = mergeNoteEdits({ base: draft.base, typed, saved })
    if (merged.note === null) {
      return {
        note: typed.note,
        links: merged.links,
        conflict: { otherNote: saved.note, baseNote: draft.base.note },
      }
    }
    shown = { note: merged.note, links: merged.links }
  } else if (
    savedAt !== null &&
    // A time that cannot be read leaves the draft, the only copy of its text
    draft.lastModified <= Date.parse(savedAt)
  ) {
    return null
  }

  // The editor's copy of the saved note is not a draft
  return notesAreTheSame(shown.note, saved.note) &&
    linksAreTheSame(shown.links, saved.links)
    ? null
    : { ...shown, conflict: null }
}
