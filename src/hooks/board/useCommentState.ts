/**
 * useCommentState Hook
 *
 * Manages comment CRUD operations for repo cards on the Kanban board.
 * All mutations use optimistic updates with database persistence.
 * Error handling includes Sentry reporting and toast feedback.
 *
 * @example
 * const { comments, handleCommentChange, handleCommentColorChange, handleCommentDelete } =
 *   useCommentState({ initialComments })
 * <SortableColumn comments={comments} onCommentChange={handleCommentChange} />
 */

import * as Sentry from '@sentry/nextjs'
import { useCallback } from 'react'
import { toast } from 'sonner'

import {
  updateComment,
  updateCommentColor,
  deleteComment,
  type CommentData,
} from '@/lib/actions/project-info'
import type { CommentColor } from '@/lib/supabase/types'

import { useServerValuesByCard } from './useServerValuesByCard'

const DEFAULT_COMMENT: CommentData = { comment: '', color: 'primary' }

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
      optimistic: (prev: CommentData | undefined) => CommentData,
      persist: () => Promise<{ success: boolean }>,
      errorMessage: string,
      successMessage?: string,
    ) => {
      const previous = comments[cardId]
      setComment(cardId, optimistic)

      // Rollback helper — used both on `{success:false}` and thrown errors so
      // a network rejection doesn't leave the UI showing un-persisted state.
      const rollback = (): void => {
        setComment(cardId, () => previous ?? DEFAULT_COMMENT)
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
        (prev) => ({ comment: newComment, color: prev?.color ?? 'primary' }),
        async () => updateComment(cardId, newComment),
        'Failed to save comment',
      ),
    [applyOptimisticUpdate],
  )

  const handleCommentColorChange = useCallback(
    async (cardId: string, color: CommentColor) =>
      applyOptimisticUpdate(
        cardId,
        (prev) => ({ comment: prev?.comment ?? '', color }),
        async () => updateCommentColor(cardId, color),
        'Failed to update comment color',
      ),
    [applyOptimisticUpdate],
  )

  const handleCommentDelete = useCallback(
    async (cardId: string) =>
      applyOptimisticUpdate(
        cardId,
        () => DEFAULT_COMMENT,
        async () => deleteComment(cardId),
        'Failed to delete comment',
        'Comment deleted',
      ),
    [applyOptimisticUpdate],
  )

  return {
    comments,
    handleCommentChange,
    handleCommentColorChange,
    handleCommentDelete,
  }
}

/**
 * Whether two comments show the same text in the same color.
 *
 * @param left - One comment.
 * @param right - Another comment.
 * @returns `true` when the text and the color match.
 * @example
 * isSameComment({ comment: 'a', color: 'blue' }, { comment: 'a', color: 'rose' }) // => false
 */
function isSameComment(left: CommentData, right: CommentData): boolean {
  return left.comment === right.comment && left.color === right.color
}
