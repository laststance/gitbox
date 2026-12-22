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
import { useCallback } from 'react'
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
  })

  const applyOptimisticUpdate = useCallback(
    async (
      cardId: string,
      change: Partial<CommentData>,
      persist: () => Promise<{ success: boolean }>,
      errorMessage: string,
      successMessage?: string,
    ) => {
      const previous = comments[cardId] ?? DEFAULT_COMMENT
      setComment(cardId, (current = DEFAULT_COMMENT) => ({
        ...current,
        ...change,
      }))

      // Rollback helper — used both on `{success:false}` and thrown errors so
      // a network rejection doesn't leave the UI showing un-persisted state.
      const rollback = (): void => {
        setComment(cardId, (current = DEFAULT_COMMENT) =>
          undoChange(current, change, previous),
        )
        toast.error(errorMessage)
      }

      try {
        const result = await persist()
        if (!result.success) {
          rollback()
          return
        }
        if (successMessage) toast.success(successMessage)
      } catch (error) {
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

/**
 * Takes one change of a comment back after the server refused it.
 *
 * The text, the color and the visibility are saved by separate requests that
 * can overlap: an edit is saved when the user leaves the editor for Hide
 * Comment. A refused one takes back its own fields only, and only while the
 * card still shows what it put there. Called by {@link useCommentState}.
 *
 * @param current - The comment on screen now.
 * @param change - What the refused request had changed.
 * @param previous - The comment from before that change.
 * @returns The comment without that change.
 * @example
 * undoChange(
 *   { comment: 'edited', color: 'blue', showComment: false },
 *   { comment: 'edited' },
 *   { comment: 'old', color: 'blue', showComment: null },
 * ) // => { comment: 'old', color: 'blue', showComment: false }
 */
function undoChange(
  current: CommentData,
  change: Partial<CommentData>,
  previous: CommentData,
): CommentData {
  const readField = <Field extends keyof CommentData>(
    field: Field,
  ): CommentData[Field] =>
    field in change && current[field] === change[field]
      ? previous[field]
      : current[field]
  return {
    comment: readField('comment'),
    color: readField('color'),
    showComment: readField('showComment'),
  }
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
