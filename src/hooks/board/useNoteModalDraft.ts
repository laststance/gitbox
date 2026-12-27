'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { type ProjectLink } from '@/components/ui/editable-url-item'
import { ActionUserError } from '@/lib/actions/types'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import {
  deleteDraftNote,
  noteDraftKey,
  selectDraftNote,
  updateDraftNote,
} from '@/lib/redux/slices/draftSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import type { RepoCardId } from '@/lib/types/brands'
import type { RepoIdentifier } from '@/lib/types/domain-primitives'
import {
  getSlateTextLength,
  nodesAddedToTheEnd,
  notesAreTheSame,
  parseSlateValue,
  serializeSlateValue,
} from '@/lib/utils/slate-utils'
import { isValidUrl } from '@/lib/validations'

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
  /** Callback to save note and links to Supabase */
  onSave: (note: string, links: ProjectLink[]) => Promise<unknown>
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
  /** Whether all link URLs are valid */
  isFormValid: boolean
  /** Redux draft state (for timestamp display) */
  draft: ReturnType<ReturnType<typeof selectDraftNote>>
  /** Handle note change from PlateEditor */
  handleNoteChange: (value: string) => void
  /** Update links array (used by LinkManager) */
  handleLinksChange: (newLinks: ProjectLink[]) => void
  /** Handle save button click */
  handleSave: () => Promise<void>
  /** Handle modal close without saving */
  handleClose: () => void
}

/**
 * Hook for managing NoteModal draft persistence with Redux.
 *
 * Owns note and links state, syncs drafts to Redux/localStorage,
 * and handles save/close: the dialog closes at once and a toast reports the
 * server's answer.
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
  const [note, setNote] = useState(shownDraft?.content ?? initialNote)
  const [links, setLinks] = useState<ProjectLink[]>(
    shownDraft?.links ?? initialLinks,
  )
  const [isSaving, setIsSaving] = useState(false)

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
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state
    setNote(opening?.content ?? initialNote)
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-derived-state
    setLinks(opening?.links ?? initialLinks)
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
    (content: string, nextLinks: ProjectLink[]): void => {
      if (
        notesAreTheSame(content, initialNote) &&
        linksAreTheSame(nextLinks, initialLinks)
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
    [cardId, dispatch, draftKey, initialLinks, initialNote],
  )

  /**
   * Handle note change from PlateEditor.
   * Saves to Redux draft state for persistence.
   *
   * @param value - JSON string (Slate format) from PlateEditor
   */
  const handleNoteChange = useCallback(
    (value: string) => {
      try {
        const slateValue = parseSlateValue(value)
        const textLength = getSlateTextLength(slateValue)

        if (textLength <= NOTE_MAX_LENGTH) {
          setNote(value)
          storeTypedDraft(value, links)
        }
      } catch {
        setNote(value)
        storeTypedDraft(value, links)
      }
    },
    [links, storeTypedDraft],
  )

  /**
   * Handle links change from LinkManager.
   * Updates links state and syncs to Redux draft.
   *
   * @param newLinks - Updated links array
   */
  const handleLinksChange = useCallback(
    (newLinks: ProjectLink[]) => {
      setLinks(newLinks)
      storeTypedDraft(note, newLinks)
    },
    [note, storeTypedDraft],
  )

  /**
   * Handle save button click.
   *
   * The modal closes at once; "saved" is said only after the server answered.
   * A refused or failed save keeps the draft, so the typed text is still there
   * when the note is opened again.
   */
  const handleSave = useCallback(async () => {
    setIsSaving(true)

    const validLinks = links.filter((link) => link.url)
    // The version Save is sending. An edit that lands while the save is in
    // flight stores a newer lastModified, and that draft has to stay.
    const savedVersion = draft?.lastModified ?? null

    onClose()

    try {
      await onSave(note, validLinks)
      dispatch(
        deleteDraftNote({
          repoKey: draftKey,
          legacyCardId: cardId,
          savedVersion,
        }),
      )
      toast.success('Project info saved', {
        description: `Note and links for ${cardTitle} have been saved.`,
      })
    } catch (error) {
      toast.error('Failed to save project info', {
        description: keptDraftMessage(error),
      })
    } finally {
      setIsSaving(false)
    }
  }, [
    note,
    links,
    onSave,
    onClose,
    cardId,
    cardTitle,
    dispatch,
    draft?.lastModified,
    draftKey,
  ])

  /**
   * Handle modal close without saving.
   * Draft is preserved in Redux for later.
   */
  const handleClose = useCallback(() => {
    onClose()
  }, [onClose])

  const isNearLimit = charCount >= NOTE_WARNING_THRESHOLD
  const charCountClass = isNearLimit
    ? `text-sm text-right ${NEAR_LIMIT_COUNTER_TEXT_CLASS}`
    : 'text-sm text-right text-muted-foreground'

  const isFormValid = links.every(
    (link) => !link.url || isValidUrl(link.url).valid,
  )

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
    draft,
    handleNoteChange,
    handleLinksChange,
    handleSave,
    handleClose,
  }
}

/**
 * Says where the typed text went after a save the server did not confirm.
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
  if (
    error instanceof ActionUserError &&
    error.errorCode === 'CARD_NOT_FOUND'
  ) {
    return 'Your text is kept. Add the repository again and open its note to save it.'
  }
  const message = error instanceof Error ? error.message : 'Please try again.'
  return `${endWithFullStop(message)} Your text is kept: open the note again to save it.`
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
 * What the user did not change follows the server: a link an agent added is
 * there next to the typed text, and Save does not delete it. The typed text
 * itself stays, whatever else of the repository was saved since. Text that was
 * added to the end of the saved note comes after it. Only when the note was
 * changed elsewhere in another way, the later one of the two wins.
 *
 * Called by {@link useNoteModalDraft} when the dialog opens.
 *
 * @param draft - The draft stored for this account and repository.
 * @param initialNote - The note the server sent.
 * @param initialLinks - The links the server sent.
 * @param savedAt - `projectinfo.updated_at`, or null when nothing is saved.
 * @returns The note and links to show, or null for the saved ones.
 */
function draftToShow(
  draft: ReturnType<ReturnType<typeof selectDraftNote>>,
  initialNote: string,
  initialLinks: ProjectLink[],
  savedAt: string | null,
): { content: string; links: ProjectLink[] } | null {
  if (!draft) return null
  const { base } = draft
  const isNoteTyped = !base || !notesAreTheSame(draft.content, base.note)
  // A row without an address is not a link yet; Save leaves it out
  const typedLinks = draft.links.filter((link) => link.url)
  const areLinksEdited = !base || !linksAreTheSame(typedLinks, base.links)
  const content = isNoteTyped ? draft.content : initialNote
  const links = areLinksEdited ? draft.links : initialLinks

  // The editor's copy of the saved note is not a draft
  if (
    notesAreTheSame(content, initialNote) &&
    linksAreTheSame(links, initialLinks)
  ) {
    return null
  }
  // The note was not saved elsewhere, or the user did not touch it
  if (base && (!isNoteTyped || notesAreTheSame(base.note, initialNote))) {
    return { content, links }
  }
  // The note only got longer since, as when an AI agent adds to it: the new
  // lines come after the typed ones
  const added = base && nodesAddedToTheEnd(base.note, initialNote)
  // The saved note can hold the typed text already, with more after it
  if (added && !nodesAddedToTheEnd(draft.content, initialNote)) {
    const typed = parseSlateValue(draft.content)
    return { content: serializeSlateValue([...typed, ...added]), links }
  }
  // Two versions of the note, or a draft of an older version, which does not
  // know what it started from. A time that is missing or cannot be read leaves
  // the draft, the only copy of its text
  const savedTime = savedAt === null ? Number.NaN : Date.parse(savedAt)
  if (!(draft.lastModified <= savedTime)) return { content, links }
  // The saved note wins. Links that were edited are not part of that question
  return base && areLinksEdited ? { content: initialNote, links } : null
}

/** Whether two lists hold the same links in the same order. */
function linksAreTheSame(left: ProjectLink[], right: ProjectLink[]): boolean {
  return (
    left.length === right.length &&
    left.every(
      ({ type, url }, index) =>
        type === right[index]?.type && url === right[index]?.url,
    )
  )
}
