/**
 * useCommentState Hook
 *
 * Manages comment CRUD operations for repo cards on the Kanban board, and
 * whether each card shows its comment.
 * All mutations use optimistic updates with database persistence, sent
 * inside {@link trackBoardWrite} as the other saves of the board.
 * Error handling includes Sentry reporting and toast feedback.
 *
 * @example
 * const { comments, handleCommentChange, handleCommentColorChange, handleCommentDelete, handleCommentVisibilityChange } =
 *   useCommentState({ initialComments })
 * <SortableColumn comments={comments} onCommentChange={handleCommentChange} />
 */

import * as Sentry from '@sentry/nextjs'
import { useCallback, useRef } from 'react'
import { toast } from 'sonner'

import {
  updateComment,
  updateCommentColor,
  updateCommentVisibility,
  deleteComment,
  type CommentData,
} from '@/lib/actions/project-info'
import { trackBoardWrite } from '@/lib/redux/slices/boardSyncSlice'
import { useAppDispatch } from '@/lib/redux/store'
import type { CommentColor } from '@/lib/supabase/types'
import { reportThrownBoardSave } from '@/lib/utils/notify-failed-board-save'
import { reportUnconfirmedBoardSave } from '@/lib/utils/report-unconfirmed-board-save'

import { useServerValuesByCard } from './useServerValuesByCard'

const DEFAULT_COMMENT: CommentData = {
  comment: '',
  color: 'primary',
  showComment: null,
}

/** One change of a card's comment, ready to be sent. */
interface CommentSave {
  /** What the failure reports call it: `comment.<name>`. */
  name: 'text' | 'color' | 'delete' | 'visibility'
  /** The fields the card shows at once. */
  change: Partial<CommentData>
  /** Calls the Server Action. */
  send: () => Promise<{ success: boolean }>
  /** The toast when it was not saved. */
  errorMessage: string
  /** The toast when it was saved. Left out, a save says nothing. */
  successMessage?: string
}

/** The saves of one card that wait for their answer. */
interface PendingSaves {
  /** The comment as the server is known to have it. */
  confirmed: CommentData
  /** How many saves of each field are on their way. */
  count: Record<keyof CommentData, number>
}

interface UseCommentStateParams {
  /**
   * Comments fetched by the Server Component, plus the comments that
   * repositories added on this page brought back (issue #216). Pass the same
   * object until it changes ({@link useServerValuesByCard}).
   */
  initialComments: Record<string, CommentData>
  /**
   * Comments of a refetch that was applied. Absent until then. The same object
   * until the next applied fetch.
   */
  fetchedComments?: Record<string, CommentData> | null
}

interface UseCommentStateReturn {
  /** Current comments map: cardId → comment data (text + color) */
  comments: Record<string, CommentData>
  /**
   * Update comment text with optimistic update + DB persist. Resolves whether
   * the server stored it: `false` after a notice that says why not, at the
   * time limit of {@link trackBoardWrite} at the latest.
   */
  handleCommentChange: (cardId: string, newComment: string) => Promise<boolean>
  /** Update comment color with optimistic update + DB persist + Sentry error tracking */
  handleCommentColorChange: (
    cardId: string,
    color: CommentColor,
  ) => Promise<void>
  /** Delete comment (clear text, reset color) with optimistic update + DB persist */
  handleCommentDelete: (cardId: string) => Promise<void>
  /**
   * Show or hide the comment of one card with optimistic update + DB persist.
   * `null` follows the board's setting Inline Comment.
   */
  handleCommentVisibilityChange: (
    cardId: string,
    showComment: boolean | null,
  ) => Promise<void>
}

/**
 * Hook for comment state management with optimistic updates. Called once by
 * {@link KanbanBoard}.
 *
 * - The server refused a save: the card shows the comment from before it.
 * - A save that broke off may be stored all the same: the card shows the
 *   comment from before it, and the board is fetched again.
 * - A save without an answer for the time limit of {@link trackBoardWrite}:
 *   a notice says so and the board is fetched, then and once more after a
 *   late answer. That answer itself changes nothing on the card.
 *
 * @param params - Initial comments from server
 * @returns Comment state and CRUD handlers
 *
 * @example
 * const { comments, handleCommentChange } = useCommentState({
 *   initialComments: serverFetchedComments,
 * })
 * // handleCommentChange('card-id', 'New comment text')
 */
export function useCommentState(
  params: UseCommentStateParams,
): UseCommentStateReturn {
  const { initialComments, fetchedComments = null } = params

  const dispatch = useAppDispatch()
  const { values: comments, setValue: setComment } = useServerValuesByCard({
    initialValues: initialComments,
    fetchedValues: fetchedComments,
  })
  const pendingSavesRef = useRef(new Map<string, PendingSaves>())

  /** Shows one change at once and saves it: `true` once it is stored. */
  const saveComment = useCallback(
    async (cardId: string, save: CommentSave): Promise<boolean> => {
      const { change } = save
      const shown = comments[cardId] ?? DEFAULT_COMMENT
      const pending = pendingSavesRef.current.get(cardId) ?? {
        confirmed: shown,
        count: { comment: 0, color: 0, showComment: 0 },
      }
      pendingSavesRef.current.set(cardId, pending)
      const isChanged = (field: keyof CommentData): boolean => field in change
      // Without a save on its way the server has what the card shows
      pending.confirmed = takeFields(
        pending.confirmed,
        shown,
        (field) => isChanged(field) && pending.count[field] === 0,
      )
      countSaves(pending, change, 1)
      setComment(cardId, (current = DEFAULT_COMMENT) => ({
        ...current,
        ...change,
      }))

      /** Puts back what this save changed and nothing has changed since. */
      const rollback = (): void => {
        const { confirmed } = pending
        // A field with a later save on its way shows that one, and a field
        // that shows something else by now was changed since
        const isLastSave = (field: keyof CommentData): boolean =>
          isChanged(field) && pending.count[field] === 0
        const fieldsToRestore = (
          ['comment', 'color', 'showComment'] as const
        ).filter(isLastSave)
        setComment(cardId, (current = DEFAULT_COMMENT) =>
          takeFields(
            current,
            confirmed,
            (field) =>
              fieldsToRestore.includes(field) &&
              current[field] === change[field],
          ),
        )
      }

      let isOverdue = false
      // The caller learns at the time limit that nothing is known: the
      // request may never settle
      let resolveOverdue = (_isStored: boolean): void => undefined
      const overdue = new Promise<boolean>((resolve) => {
        resolveOverdue = resolve
      })

      const readAnswer = async (): Promise<boolean> => {
        try {
          const result = await trackBoardWrite(dispatch, save.send(), () => {
            isOverdue = true
            // A later save has to be able to go back to what the fetch brings
            countSaves(pending, change, -1)
            reportUnconfirmedBoardSave(`comment.${save.name}`)
            resolveOverdue(false)
          })
          // Too late to act on: trackBoardWrite fetches the board once more
          if (isOverdue) return false
          countSaves(pending, change, -1)
          if (!result.success) {
            rollback()
            toast.error(save.errorMessage)
            return false
          }
          pending.confirmed = { ...pending.confirmed, ...change }
          if (save.successMessage) toast.success(save.successMessage)
          return true
        } catch (error) {
          Sentry.captureException(error, {
            tags: { action: `comment.${save.name}` },
            extra: { cardId },
          })
          if (isOverdue) return false
          countSaves(pending, change, -1)
          rollback()
          // The request broke off, so the change may be stored all the same
          reportThrownBoardSave(dispatch, save.errorMessage, 'restored')
          return false
        }
      }

      return Promise.race([readAnswer(), overdue])
    },
    [comments, setComment, dispatch],
  )

  const handleCommentChange = useCallback(
    async (cardId: string, newComment: string) =>
      saveComment(cardId, {
        name: 'text',
        change: { comment: newComment },
        send: async () => updateComment(cardId, newComment),
        errorMessage: 'Failed to save comment',
      }),
    [saveComment],
  )

  const handleCommentColorChange = useCallback(
    async (cardId: string, color: CommentColor) => {
      await saveComment(cardId, {
        name: 'color',
        change: { color },
        send: async () => updateCommentColor(cardId, color),
        errorMessage: 'Failed to update comment color',
      })
    },
    [saveComment],
  )

  const handleCommentDelete = useCallback(
    async (cardId: string) => {
      await saveComment(cardId, {
        name: 'delete',
        // Whether the card shows its comment is not part of the comment
        change: {
          comment: DEFAULT_COMMENT.comment,
          color: DEFAULT_COMMENT.color,
        },
        send: async () => deleteComment(cardId),
        errorMessage: 'Failed to delete comment',
        successMessage: 'Comment deleted',
      })
    },
    [saveComment],
  )

  const handleCommentVisibilityChange = useCallback(
    async (cardId: string, showComment: boolean | null) => {
      await saveComment(cardId, {
        name: 'visibility',
        change: { showComment },
        send: async () => updateCommentVisibility(cardId, showComment),
        errorMessage: 'Failed to update comment visibility',
      })
    },
    [saveComment],
  )

  return {
    comments,
    handleCommentChange,
    handleCommentColorChange,
    handleCommentDelete,
    handleCommentVisibilityChange,
  }
}

/** Counts a save of the changed fields in (1) or out (-1). */
function countSaves(
  pending: PendingSaves,
  change: Partial<CommentData>,
  step: 1 | -1,
): void {
  if ('comment' in change) pending.count.comment += step
  if ('color' in change) pending.count.color += step
  if ('showComment' in change) pending.count.showComment += step
}

/**
 * Takes some fields of a comment from another copy of it and keeps the rest.
 *
 * The text, the color and the visibility are saved by separate requests that
 * can overlap, so every step of {@link useCommentState} works field by field.
 *
 * @param comment - The comment whose other fields stay.
 * @param source - The copy the fields are taken from.
 * @param shouldTake - Whether a field is taken.
 * @returns A new comment.
 * @example
 * takeFields(onScreen, saved, (field) => field === 'color')
 * // => { ...onScreen, color: saved.color }
 */
function takeFields(
  comment: CommentData,
  source: CommentData,
  shouldTake: (field: keyof CommentData) => boolean,
): CommentData {
  return {
    comment: shouldTake('comment') ? source.comment : comment.comment,
    color: shouldTake('color') ? source.color : comment.color,
    showComment: shouldTake('showComment')
      ? source.showComment
      : comment.showComment,
  }
}
