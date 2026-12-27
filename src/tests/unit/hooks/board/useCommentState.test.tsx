/**
 * Unit Tests: useCommentState saves the comments of a board, adopts those of
 * cards added later and keeps whether each card shows its comment
 *
 * The board reads its comments once per page load. A repository added again
 * brings its comment back (issue #216): the board page passes it in with the
 * comments it already had, and the hook takes the cards it has not seen yet
 * without undoing what the user did to the others. A fetch of the board
 * replaces all comments: the store applies none that is older than a save
 * (issue #353, useBoardServerSync.test.tsx).
 *
 * @see src/hooks/board/useCommentState.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import { renderHook, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useCommentState } from '@/hooks/board/useCommentState'
import type { CommentData } from '@/lib/actions/project-info'
import {
  updateComment,
  updateCommentVisibility,
} from '@/lib/actions/project-info'
import boardSyncReducer from '@/lib/redux/slices/boardSyncSlice'

vi.mock('@/lib/actions/project-info', () => ({
  updateComment: vi.fn(async () => ({ success: true })),
  updateCommentColor: vi.fn(async () => ({ success: true })),
  deleteComment: vi.fn(async () => ({ success: true })),
  updateCommentVisibility: vi.fn(async () => ({ success: true })),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

interface CommentProps {
  initialComments: Record<string, CommentData>
  fetchedComments?: Record<string, CommentData> | null
}

/** The hook on a board of its own store, with the comments of the page. */
function renderComments(initialComments: Record<string, CommentData>) {
  const store = configureStore({ reducer: { boardSync: boardSyncReducer } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  const initialProps: CommentProps = { initialComments }
  const hook = renderHook((props: CommentProps) => useCommentState(props), {
    wrapper,
    initialProps,
  })
  return { ...hook, store }
}

describe('useCommentState', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('hides the comment of one card and keeps it hidden through an edit, a color and a delete', async () => {
    // Arrange
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
      'card-2': { comment: 'another', color: 'primary', showComment: null },
    }
    const { result } = renderComments(firstComments)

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
    const { result } = renderComments(firstComments)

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
      const { result } = renderComments(firstComments)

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
    const { result } = renderComments(firstComments)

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
    const { result } = renderComments(firstComments)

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
    const { result, rerender } = renderComments(firstComments)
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

  test('shows every comment as a fetch of the board brings it, also one that went back to its first text in another tab', async () => {
    // Arrange: an edit here was saved
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
      'card-2': { comment: 'also there', color: 'primary', showComment: null },
    }
    const { result, rerender } = renderComments(firstComments)
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited here')
    })

    // Act: another tab put the first text back, hid it, took the card of the
    // second comment off the board and added a third
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'from the page',
          color: 'blue',
          showComment: false,
        },
        'card-3': { comment: 'new there', color: 'green', showComment: null },
      },
    })

    // Assert
    expect(result.current.comments).toEqual({
      'card-1': { comment: 'from the page', color: 'blue', showComment: false },
      'card-3': { comment: 'new there', color: 'green', showComment: null },
    })
  })

  test('holds back a fetch of the board while a comment is being saved', async () => {
    // Arrange
    let answer = (): void => undefined
    vi.mocked(updateComment).mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          answer = (): void => resolve({ success: true, data: undefined })
        }),
    )
    const { result, store } = renderComments({
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    })

    // Act
    act(() => {
      void result.current.handleCommentChange('card-1', 'edited')
    })
    const pendingBeforeAnswer = store.getState().boardSync.pendingWriteCount
    await act(async () => answer())

    // Assert
    expect(pendingBeforeAnswer).toBe(1)
    expect(store.getState().boardSync.pendingWriteCount).toBe(0)
    expect(store.getState().boardSync.isRefreshWanted).toBe(false)
  })

  test('says after 15 seconds without an answer that the comment may not be saved, and shows what the fetch then brings', async () => {
    // Arrange
    vi.useFakeTimers()
    let answer = (): void => undefined
    vi.mocked(updateComment).mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          answer = (): void => resolve({ success: false, error: 'Not saved.' })
        }),
    )
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result, rerender, store } = renderComments(firstComments)
    act(() => {
      void result.current.handleCommentChange('card-1', 'edited')
    })

    // Act
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Assert: the text stays, the user is told, the board is fetched past
    // the save that waits
    expect(result.current.comments['card-1']?.comment).toBe('edited')
    expect(toast.warning).toHaveBeenCalledWith(
      'Could not confirm that the change was saved',
      expect.anything(),
    )
    expect(store.getState().boardSync).toMatchObject({
      isRefreshWanted: true,
      refreshBypassesActionQueue: true,
    })

    // The fetch shows what is stored, and the late answer says nothing more
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': {
          comment: 'from the page',
          color: 'blue',
          showComment: null,
        },
      },
    })
    await act(async () => answer())
    expect(result.current.comments['card-1']?.comment).toBe('from the page')
    expect(toast.error).not.toHaveBeenCalled()
  })

  test('puts the last known comment back when a save is refused after another one got no answer', async () => {
    // Arrange: the first edit is never answered, and a fetch brought its text
    vi.useFakeTimers()
    vi.mocked(updateComment).mockImplementationOnce(
      async () => new Promise(() => undefined),
    )
    const firstComments: Record<string, CommentData> = {
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    }
    const { result, rerender } = renderComments(firstComments)
    act(() => {
      void result.current.handleCommentChange('card-1', 'first edit')
    })
    await act(async () => vi.advanceTimersByTimeAsync(15_000))
    rerender({
      initialComments: firstComments,
      fetchedComments: {
        'card-1': { comment: 'first edit', color: 'blue', showComment: null },
      },
    })
    vi.mocked(updateComment).mockResolvedValueOnce({
      success: false,
      error: 'Not saved.',
    })

    // Act
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'second edit')
    })

    // Assert
    expect(result.current.comments['card-1']?.comment).toBe('first edit')
    expect(toast.error).toHaveBeenCalledWith('Failed to save comment')
  })

  test('puts the comment back and has the board fetched when the save broke off, because it may be stored', async () => {
    // Arrange
    vi.mocked(updateComment).mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    )
    const { result, store } = renderComments({
      'card-1': { comment: 'from the page', color: 'blue', showComment: null },
    })

    // Act
    await act(async () => {
      await result.current.handleCommentChange('card-1', 'edited')
    })

    // Assert
    expect(result.current.comments['card-1']?.comment).toBe('from the page')
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(toast.error).toHaveBeenCalledWith('Failed to save comment', {
      id: 'board-save-failed',
      description: 'Reloading the board to show what was saved.',
    })
  })
})
