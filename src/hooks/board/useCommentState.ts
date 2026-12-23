/**
 * useCommentState Hook
 *
 * Manages comment CRUD operations for repo cards on the Kanban board, and
 * whether each card shows its comment.
 * All mutations use optimistic updates with database persistence.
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
import type { CommentColor } from '@/lib/supabase/types'

import { useServerValuesByCard } from './useServerValuesByCard'

const DEFAULT_COMMENT: CommentData = {
  comment: '',
  color: 'primary',
  showComment: null,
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
  /** Update comment text with optimistic update + DB persist */
  handleCommentChange: (cardId: string, newComment: string) => Promise<void>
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
 * Hook for comment state management with optimistic updates.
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

  const { values: comments, setValue: setComment } = useServerValuesByCard({
    initialValues: initialComments,
    fetchedValues: fetchedComments,
    isSame: isSameComment,
    mergeFetched: mergeFetchedComment,
  })
  const pendingSavesRef = useRef(new Map<string, PendingSaves>())

  const applyOptimisticUpdate = useCallback(
    async (
      cardId: string,
      change: Partial<CommentData>,
      persist: () => Promise<{ success: boolean }>,
      errorMessage: string,
      successMessage?: string,
    ) => {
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

      // Rollback helper — used both on `{success:false}` and thrown errors so
      // a network rejection doesn't leave the UI showing un-persisted state.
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
        toast.error(errorMessage)
      }

      try {
        const result = await persist()
        countSaves(pending, change, -1)
        if (!result.success) {
          rollback()
          return
        }
        pending.confirmed = { ...pending.confirmed, ...change }
        if (successMessage) toast.success(successMessage)
      } catch (error) {
        countSaves(pending, change, -1)
        Sentry.captureException(error, {
          extra: { context: 'useCommentState.applyOptimisticUpdate', cardId },
        })
        rollback()
      }
    },
    [comments, setComment],
  )

  const handleCommentChange = useCallback(
    async (cardId: string, newComment: string) =>
      applyOptimisticUpdate(
        cardId,
        { comment: newComment },
        async () => updateComment(cardId, newComment),
        'Failed to save comment',
      ),
    [applyOptimisticUpdate],
  )

  const handleCommentColorChange = useCallback(
    async (cardId: string, color: CommentColor) =>
      applyOptimisticUpdate(
        cardId,
        { color },
        async () => updateCommentColor(cardId, color),
        'Failed to update comment color',
      ),
    [applyOptimisticUpdate],
  )

  const handleCommentDelete = useCallback(
    async (cardId: string) =>
      applyOptimisticUpdate(
        cardId,
        // Whether the card shows its comment is not part of the comment
        { comment: DEFAULT_COMMENT.comment, color: DEFAULT_COMMENT.color },
        async () => deleteComment(cardId),
        'Failed to delete comment',
        'Comment deleted',
      ),
    [applyOptimisticUpdate],
  )

  const handleCommentVisibilityChange = useCallback(
    async (cardId: string, showComment: boolean | null) =>
      applyOptimisticUpdate(
        cardId,
        { showComment },
        async () => updateCommentVisibility(cardId, showComment),
        'Failed to update comment visibility',
      ),
    [applyOptimisticUpdate],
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

/**
 * Takes the fields of a fetched comment that differ from the last copy of the
 * server. One that does not may have been read before this tab changed it.
 */
function mergeFetchedComment(
  onScreen: CommentData,
  lastCopy: CommentData,
  fetched: CommentData,
): CommentData {
  return takeFields(
    onScreen,
    fetched,
    (field) => fetched[field] !== lastCopy[field],
  )
}

/**
 * Whether two comments show the same: the text, the color and whether the
 * card shows it.
 *
 * @param left - One comment.
 * @param right - Another comment.
 * @returns `true` when all three match.
 * @example
 * isSameComment({ comment: 'a', color: 'blue', showComment: null }, { comment: 'a', color: 'blue', showComment: false }) // => false
 */
function isSameComment(left: CommentData, right: CommentData): boolean {
  return (
    left.comment === right.comment &&
    left.color === right.color &&
    left.showComment === right.showComment
  )
}
