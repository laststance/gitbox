/**
 * Unit Tests: useCommentState adopts the comments of cards added later and
 * keeps whether each card shows its comment
 *
 * The board reads its comments once per page load. A repository added again
 * brings its comment back (issue #216): the board page passes it in with the
 * comments it already had, and the hook takes the cards it has not seen yet
 * without undoing what the user did to the others.
 *
 * @see src/hooks/board/useCommentState.ts
 */

import { renderHook, act } from '@testing-library/react'
import { toast } from 'sonner'
import { describe, expect, test, vi } from 'vitest'

import { useCommentState } from '@/hooks/board/useCommentState'
import type { CommentData } from '@/lib/actions/project-info'
import {
  updateComment,
  updateCommentVisibility,
} from '@/lib/actions/project-info'

vi.mock('@/lib/actions/project-info', () => ({
  updateComment: vi.fn(async () => ({ success: true })),
  updateCommentColor: vi.fn(async () => ({ success: true })),
  deleteComment: vi.fn(async () => ({ success: true })),
  updateCommentVisibility: vi.fn(async () => ({ success: true })),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

describe('useCommentState', () => {
  test('hides the comment of one card and keeps it hidden through an edit, a color and a delete', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
      'card-2': { comment: 'another', color: 'primary', showComment: null },
    }
    const { result } = renderHook(() =>
      useCommentState({ initialComments: firstComments }),
    )

    // Act
    await act(async () => {
      await result.current.handleCommentVisibilityChange('card-1', false)
    })

    // Assert: the text and the color stay, and so does the other card
    expect(updateCommentVisibility).toHaveBeenCalledWith('card-1', false)
    expect(result.current.comments).toEqual({
      'card-1': { comment: 'from the page', color: 'blue', showComment: false },
      'card-2': { comment: 'another', color: 'primary', showComment: null },
    })

    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited')
    })
    await act(async () => {
      await result.current.handleCommentColorChange('card-1', 'rose')
    })
    expect(result.current.comments['card-1']).toEqual({
      comment: 'edited',
      color: 'rose',
      showComment: false,
    })
    await act(async () => {
      await result.current.handleCommentDelete('card-1')
    })
    expect(result.current.comments['card-1']).toEqual({
      comment: '',
      color: 'primary',
      showComment: false,
    })
  })

  test('shows the comment again and says so when the server does not save that it is hidden', async () => {
    // Arrange
    vi.mocked(updateCommentVisibility).mockResolvedValueOnce({
      success: false,
      error: 'Too many project info requests.',
    })
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result } = renderHook(() =>
      useCommentState({ initialComments: firstComments }),
    )

    // Act
    await act(async () => {
      await result.current.handleCommentVisibilityChange('card-1', false)
    })

    // Assert
    expect(result.current.comments['card-1']).toEqual({
      comment: 'from the page',
      color: 'blue',
      showComment: null,
    })
    expect(toast.error).toHaveBeenCalledWith(
      'Failed to update comment visibility',
    )
  })

  test.each([
    {
      refused: 'the edit',
      kept: 'the comment hidden',
      failing: updateComment,
      expected: { comment: 'from the page', color: 'blue', showComment: false },
    },
    {
      refused: 'Hide Comment',
      kept: 'the edited text',
      failing: updateCommentVisibility,
      expected: { comment: 'edited', color: 'blue', showComment: null },
    },
  ])(
    'keeps $kept when the server refuses $refused',
    async ({ failing, expected }) => {
      // Arrange: the server refuses one of the two, after both were pressed
      let refuse = (): void => undefined
      vi.mocked(failing).mockImplementationOnce(
        async () =>
          new Promise((resolve) => {
            refuse = (): void =>
              resolve({ success: false, error: 'Not saved.' })
          }),
      )
      const firstComments: Record<string, CommentData> = {
        'card-1': {
          comment: 'from the page',
          color: 'blue',
          showComment: null,
        },
      }
      const { result } = renderHook(() =>
        useCommentState({ initialComments: firstComments }),
      )

      // Act: an edit, and Hide Comment before its answer
      act(() => {
        void result.current.handleCommentChange('card-1', 'edited')
      })
      act(() => {
        void result.current.handleCommentVisibilityChange('card-1', false)
      })
      await act(async () => refuse())

      // Assert
      expect(result.current.comments['card-1']).toEqual(expected)
    },
  )

  test('a comment that is not saved does not take back the text typed after it', async () => {
    // Arrange: the first of two edits is refused after the second was sent
    let refuse = (): void => undefined
    vi.mocked(updateComment).mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          refuse = (): void => resolve({ success: false, error: 'Not saved.' })
        }),
    )
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result } = renderHook(() =>
      useCommentState({ initialComments: firstComments }),
    )

    // Act
    act(() => {
      void result.current.handleCommentChange('card-1', 'first edit')
    })
    act(() => {
      void result.current.handleCommentChange('card-1', 'second edit')
    })
    await act(async () => refuse())

    // Assert
    expect(result.current.comments['card-1']?.comment).toBe('second edit')
  })

  test('two refused presses, Hide Comment and Show Comment, leave the comment as it was', async () => {
    // Arrange: both are refused, in the order they were sent
    const refusals: (() => void)[] = []
    vi.mocked(updateCommentVisibility).mockImplementation(
      async () =>
        new Promise((resolve) => {
          refusals.push(() => resolve({ success: false, error: 'Not saved.' }))
        }),
    )
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result } = renderHook(() =>
      useCommentState({ initialComments: firstComments }),
    )

    // Act
    act(() => {
      void result.current.handleCommentVisibilityChange('card-1', false)
    })
    act(() => {
      void result.current.handleCommentVisibilityChange('card-1', null)
    })
    expect(refusals).toHaveLength(2)
    for (const refuse of refusals) await act(async () => refuse())

    // Assert
    expect(result.current.comments['card-1']?.showComment).toBeNull()
    vi.mocked(updateCommentVisibility).mockImplementation(async () => ({
      success: true,
      data: undefined,
    }))
  })

  interface CommentProps {
    initialComments: Record<string, CommentData>
    fetchedComments: Record<string, CommentData> | null
  }

  // Value: protects=a card added again shows its kept comment without a reload, and an edit made on another card is not undone by it (eng review R1); fails_when=the hook keeps its first state only, or replaces local edits with the prop; why_new=the hook had no test; seam=none; no_claim=the server answer of the add (repo-cards.placement.test.ts, repository-memory.spec.ts)
  test('shows the comment of a card added later and keeps the comment the user just edited', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': {
        comment: 'from the page',
        color: 'primary',
        showComment: null,
      },
    }
    const { result, rerender } = renderHook(
      ({ initialComments }) => useCommentState({ initialComments }),
      { initialProps: { initialComments: firstComments } },
    )
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited here')
    })

    // Act: the board page adds the comment the re-added repository kept
    rerender({
      initialComments: {
        ...firstComments,
        'card-2': {
          comment: 'v2.0リリース準備中',
          color: 'blue',
          showComment: null,
        },
      },
    })

    // Assert
    expect(vi.mocked(updateComment)).toHaveBeenCalledWith(
      'card-1',
      'edited here',
    )
    expect(result.current.comments).toEqual({
      'card-1': { comment: 'edited here', color: 'primary', showComment: null },
      'card-2': {
        comment: 'v2.0リリース準備中',
        color: 'blue',
        showComment: null,
      },
    })
  })

  // Value: protects=a comment changed in another tab shows up after a refetch, and an edit on this tab stays when that read still has the previous text (TODOS.md board settings refetch); fails_when=the hook keeps every comment from the first paint, or a stale read puts the previous text back; why_new=a refetch did not reach this hook; seam=none; no_claim=the fetch itself (useBoardServerSync.test.tsx)
  test('shows a comment changed in another tab and keeps a comment edited here when the fetch still has its previous text', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': {
        comment: 'from the page',
        color: 'primary',
        showComment: null,
      },
      'card-2': {
        comment: 'also from the page',
        color: 'primary',
        showComment: null,
      },
    }
    const initialProps: CommentProps = {
      initialComments: firstComments,
      fetchedComments: null,
    }
    const { result, rerender } = renderHook(
      (props: CommentProps) => useCommentState(props),
      { initialProps },
    )
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited here')
    })

    // Act
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'from the page',
          color: 'primary',
          showComment: null,
        },
        'card-2': {
          comment: 'changed elsewhere',
          color: 'blue',
          showComment: null,
        },
        'card-3': {
          comment: 'added elsewhere',
          color: 'green',
          showComment: null,
        },
      },
    })

    // Assert
    expect(result.current.comments).toEqual({
      'card-1': { comment: 'edited here', color: 'primary', showComment: null },
      'card-2': {
        comment: 'changed elsewhere',
        color: 'blue',
        showComment: null,
      },
      'card-3': {
        comment: 'added elsewhere',
        color: 'green',
        showComment: null,
      },
    })
  })

  test('hides a comment that was hidden in another tab once the board is fetched', () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'same text', color: 'primary', showComment: null },
    }
    const initialProps: CommentProps = {
      initialComments: firstComments,
      fetchedComments: null,
    }
    const { result, rerender } = renderHook(
      (props: CommentProps) => useCommentState(props),
      { initialProps },
    )

    // Act: only the visibility differs
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'same text',
          color: 'primary',
          showComment: false,
        },
      },
    })

    // Assert
    expect(result.current.comments['card-1']?.showComment).toBe(false)
  })

  test('a fetch sent before Hide Comment brings the saved text and does not show the comment again', async () => {
    // Arrange: an edit is saved, a fetch reads the board, then the owner hides
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result, rerender } = renderHook<
      ReturnType<typeof useCommentState>,
      CommentProps
    >((props) => useCommentState(props), {
      initialProps: { initialComments: firstComments, fetchedComments: null },
    })
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited')
    })
    await act(async () => {
      await result.current.handleCommentVisibilityChange('card-1', false)
    })

    // Act: the fetch lands with the edit and without the press
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': { comment: 'edited', color: 'blue', showComment: null },
      },
    })

    // Assert
    expect(result.current.comments['card-1']).toEqual({
      comment: 'edited',
      color: 'blue',
      showComment: false,
    })
  })

  test('a comment hidden in another tab is hidden here, and the text just edited here stays', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result, rerender } = renderHook<
      ReturnType<typeof useCommentState>,
      CommentProps
    >((props) => useCommentState(props), {
      initialProps: { initialComments: firstComments, fetchedComments: null },
    })
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited')
    })

    // Act: the fetch was read before the edit was saved
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'from the page',
          color: 'blue',
          showComment: false,
        },
      },
    })

    // Assert
    expect(result.current.comments['card-1']).toEqual({
      comment: 'edited',
      color: 'blue',
      showComment: false,
    })
  })

  // Value: protects=a comment removed in another tab leaves the card, while an edit on this tab stays when that read no longer has the card; fails_when=a removed comment stays, or an edit is dropped with the card; why_new=the refetch can omit a card; seam=none; no_claim=deleting the card
  test('drops a comment the fetch no longer has and keeps one edited here', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': {
        comment: 'from the page',
        color: 'primary',
        showComment: null,
      },
      'card-2': {
        comment: 'also from the page',
        color: 'primary',
        showComment: null,
      },
    }
    const initialProps: CommentProps = {
      initialComments: firstComments,
      fetchedComments: null,
    }
    const { result, rerender } = renderHook(
      (props: CommentProps) => useCommentState(props),
      { initialProps },
    )
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited here')
    })

    // Act: the other tab's board no longer has either card
    rerender({
      initialComments: firstComments,
      fetchedComments: {},
    })

    // Assert
    expect(result.current.comments).toEqual({
      'card-1': { comment: 'edited here', color: 'primary', showComment: null },
    })
  })

  // Value: protects=a comment written here on a card the page never sent stays when a refetch does not have that card (CodeRabbit on #279); fails_when=the fetch deletes a comment that has no server baseline; why_new=the omit path kept a comment only when a baseline existed and differed; seam=none; no_claim=the comment save reaching the database
  test('keeps a comment written here on a card the fetch does not have', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': {
        comment: 'from the page',
        color: 'primary',
        showComment: null,
      },
    }
    const initialProps: CommentProps = {
      initialComments: firstComments,
      fetchedComments: null,
    }
    const { result, rerender } = renderHook(
      (props: CommentProps) => useCommentState(props),
      { initialProps },
    )
    await act(async () => {
      await result.current.handleCommentChange('card-9', 'written here')
    })

    // Act: the read does not have the card this comment was written on
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'from the page',
          color: 'primary',
          showComment: null,
        },
      },
    })

    // Assert
    expect(result.current.comments).toEqual({
      'card-1': {
        comment: 'from the page',
        color: 'primary',
        showComment: null,
      },
      'card-9': {
        comment: 'written here',
        color: 'primary',
        showComment: null,
      },
    })
  })
})
