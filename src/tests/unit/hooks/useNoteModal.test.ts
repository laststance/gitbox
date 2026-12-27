/**
 * Unit Tests: useNoteModal Hook
 *
 * Tests for note modal state management including:
 * - Modal open/close state
 * - Note fetching from server
 * - Note saving
 * - Error handling
 */

import * as Sentry from '@sentry/nextjs'
import { renderHook, act } from '@testing-library/react'
import { destr } from 'destr'
import { toast } from 'sonner'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { useNoteModal } from '@/hooks/board/useNoteModal'
import { getProjectInfo, upsertProjectInfo } from '@/lib/actions/project-info'
import type { RepoCardForRedux } from '@/lib/models/domain'
import { updateDraftNote } from '@/lib/redux/slices/draftSlice'
import { storageApi, store, writeWaitingState } from '@/lib/redux/store'
import { toBoardId, toRepoCardId, toStatusListId } from '@/lib/types/brands'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}))

// Mock server actions
vi.mock('@/lib/actions/project-info', () => ({
  getProjectInfo: vi.fn(),
  upsertProjectInfo: vi.fn(),
}))

const mockGetProjectInfo = vi.mocked(getProjectInfo)
const mockUpsertProjectInfo = vi.mocked(upsertProjectInfo)

describe('useNoteModal', () => {
  const mockRepoCards: RepoCardForRedux[] = [
    {
      id: toRepoCardId('card-1'),
      title: 'test/repo-1',
      description: 'Test repository 1',
      statusId: toStatusListId('status-1'),
      boardId: toBoardId('board-1'),
      repoOwner: 'test',
      repoName: 'repo-1',
      order: 0,
      meta: {},
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
    {
      id: toRepoCardId('card-2'),
      title: 'test/repo-2',
      description: 'Test repository 2',
      statusId: toStatusListId('status-1'),
      boardId: toBoardId('board-1'),
      repoOwner: 'test',
      repoName: 'repo-2',
      order: 1,
      meta: {},
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetProjectInfo.mockReset()
    mockUpsertProjectInfo.mockReset()
  })

  describe('Initial State', () => {
    test('should have correct initial state', () => {
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      expect(result.current.isOpen).toBe(false)
      expect(result.current.cardId).toBeNull()
      expect(result.current.cardTitle).toBe('')
      expect(result.current.initialNote).toBe('')
      expect(result.current.initialLinks).toEqual([])
    })
  })

  describe('open()', () => {
    test('should open modal and fetch note and links for card', async () => {
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: {
          note: 'Existing note content',
          comment: '',
          links: [{ url: 'https://vercel.app', type: 'vercel' }],
          updatedAt: '2026-10-17T00:00:00.000Z',
        },
      })

      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      expect(result.current.isOpen).toBe(true)
      expect(result.current.cardId).toBe('card-1')
      expect(result.current.cardTitle).toBe('test/repo-1')
      expect(result.current.initialNote).toBe('Existing note content')
      expect(result.current.initialLinks).toEqual([
        { url: 'https://vercel.app', type: 'vercel' },
      ])
      expect(result.current.savedAt).toBe('2026-10-17T00:00:00.000Z')
      expect(mockGetProjectInfo).toHaveBeenCalledWith('card-1')
    })

    test('should set empty note and links when no project info exists', async () => {
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: null,
      })

      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      expect(result.current.isOpen).toBe(true)
      expect(result.current.initialNote).toBe('')
      expect(result.current.initialLinks).toEqual([])
      expect(result.current.savedAt).toBeNull()
    })

    // Value: protects=a note that could not be read is never shown as empty, where a save would overwrite it with nothing (issue #216 review, Codex O1); fails_when=open() opens an empty editor on a failed read again, or keeps the card so a closed dialog stays mounted; why_new=the old test asserted the empty editor; seam=none; no_claim=the real read failure (mocked action)
    test('keeps the note dialog closed and says why when the note cannot be read', async () => {
      // Arrange
      mockGetProjectInfo.mockResolvedValueOnce({
        success: false,
        error: 'Network error',
      })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Act
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Assert: closed, and no dialog stays mounted for the card
      expect(result.current.isOpen).toBe(false)
      expect(result.current.cardId).toBeNull()
      expect(toast.error).toHaveBeenCalledWith('Failed to load project info', {
        description: 'Network error',
      })
    })

    // Value: protects=a note request that gets no answer (offline, a deploy in between) still tells the user why the note did not open (red team review of #216); fails_when=open() lets the rejection escape, which the card menu drops unseen; why_new=the test above covers a refused read only; seam=none; no_claim=how Next.js rejects a Server Action that lost its connection (mocked rejection)
    test('keeps the note dialog closed and says why when the note request gets no answer', async () => {
      // Arrange
      const transportError = new TypeError('Failed to fetch')
      mockGetProjectInfo.mockRejectedValueOnce(transportError)
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Act
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Assert
      expect(result.current.isOpen).toBe(false)
      expect(result.current.cardId).toBeNull()
      expect(toast.error).toHaveBeenCalledWith('Failed to load project info', {
        description: 'Please try again.',
      })
      expect(Sentry.captureException).toHaveBeenCalledWith(transportError, {
        extra: { context: 'useNoteModal.open', cardId: 'card-1' },
      })
    })

    // Value: protects=opening a second card drops the note of the first when that read answers later; fails_when=the slower read opens its card over the one the user asked for last; why_new=open() applied every answer, whichever card it was for; seam=none; no_claim=how long a read takes
    test('brings the draft another tab typed after it had saved the one of this tab', async () => {
      // Arrange: typed here; opened, saved with a link and typed again there
      await vi.waitFor(() => expect(storageApi.hasHydrated()).toBe(true))
      const repoKey = 'user-1/test/repo-1'
      const base = { note: 'the old note', links: [] }
      store.dispatch(
        updateDraftNote({ repoKey, content: 'typed here', links: [], base }),
      )
      writeWaitingState()
      const stored = destr<{
        state: { draft: { notes: Record<string, object> } }
      }>(localStorage.getItem('gitbox-state'))
      stored.state.draft.notes[repoKey] = {
        repoKey,
        content: 'typed there after the save',
        links: [],
        lastModified: Date.now() + 1000,
      }
      localStorage.setItem('gitbox-state', JSON.stringify(stored))
      mockGetProjectInfo.mockResolvedValue({
        success: true,
        data: {
          note: 'typed here',
          links: [{ type: 'docs', url: 'https://docs.example' }],
          updatedAt: new Date().toISOString(),
        },
      })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Act
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Assert
      expect(store.getState().draft.notes[repoKey]?.content).toBe(
        'typed there after the save',
      )
    })

    test('a read that breaks off after the user has left the page tells nothing', async () => {
      // Arrange
      const answer = Promise.withResolvers<never>()
      mockGetProjectInfo.mockReturnValueOnce(answer.promise)
      const { result, unmount } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )
      const opening = result.current.open(toRepoCardId('card-1'))

      // Act
      unmount()
      answer.reject(new Error('Failed to fetch'))
      await opening

      // Assert
      expect(toast.error).not.toHaveBeenCalled()
    })

    test('keeps the card that was opened later when an earlier note arrives after it', async () => {
      // Arrange
      let finishFirst: (
        value: Awaited<ReturnType<typeof getProjectInfo>>,
      ) => void
      const firstRead = new Promise<Awaited<ReturnType<typeof getProjectInfo>>>(
        (resolve) => {
          finishFirst = resolve
        },
      )
      mockGetProjectInfo.mockImplementation(async (cardId: string) => {
        if (cardId === 'card-1') return firstRead
        return {
          success: true,
          data: { note: 'note of the second card', comment: '', links: [] },
        }
      })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Act: the first read is still running when the second card is opened
      let firstOpen: Promise<unknown> = Promise.resolve()
      act(() => {
        firstOpen = result.current.open(toRepoCardId('card-1'))
      })
      await act(async () => {
        await result.current.open(toRepoCardId('card-2'))
      })
      await act(async () => {
        finishFirst({
          success: true,
          data: { note: 'note of the first card', comment: '', links: [] },
        })
        await firstOpen
      })

      // Assert
      expect(result.current.isOpen).toBe(true)
      expect(result.current.cardId).toBe('card-2')
      expect(result.current.cardTitle).toBe('test/repo-2')
      expect(result.current.initialNote).toBe('note of the second card')
    })

    // Value: protects=a note that was read before a save cannot open over the one read after it; fails_when=an answer counts for its card and not for its request; why_new=Project Cockpit can ask for one card twice in a row; seam=none; no_claim=what the editor does with the text
    test('opens with the later answer when one card is asked for twice', async () => {
      // Arrange
      const older =
        Promise.withResolvers<Awaited<ReturnType<typeof getProjectInfo>>>()
      mockGetProjectInfo
        .mockReturnValueOnce(older.promise)
        .mockResolvedValueOnce({
          success: true,
          data: { note: 'after the save', links: [] },
        })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Act
      await act(async () => {
        const first = result.current.open(toRepoCardId('card-1'))
        await result.current.open(toRepoCardId('card-1'))
        older.resolve({
          success: true,
          data: { note: 'before the save', links: [] },
        })
        await first
      })

      // Assert
      expect(result.current.initialNote).toBe('after the save')
    })

    test('should not open when card is not found', async () => {
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      await act(async () => {
        await result.current.open(toRepoCardId('non-existent-card'))
      })

      expect(result.current.isOpen).toBe(false)
      expect(mockGetProjectInfo).not.toHaveBeenCalled()
    })
  })

  describe('close()', () => {
    test('should close modal and reset state', async () => {
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: {
          note: 'Existing note',
          comment: '',
          links: [],
        },
      })

      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Open first
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      expect(result.current.isOpen).toBe(true)

      // Close
      act(() => {
        result.current.close()
      })

      expect(result.current.isOpen).toBe(false)
      expect(result.current.cardId).toBeNull()
      expect(result.current.cardTitle).toBe('')
      expect(result.current.initialNote).toBe('')
      expect(result.current.initialLinks).toEqual([])
    })
  })

  describe('save()', () => {
    // Value: protects=a refused save reaches the dialog as an error, so the draft is kept (issue #216 review, Codex O1); fails_when=save() ignores the action's { success: false } again; why_new=the save tests only covered success; seam=none; no_claim=the database refusal itself (mocked action)
    test('rejects with the server message when the save is refused', async () => {
      // Arrange
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: { note: 'Old note', comment: '', links: [] },
      })
      mockUpsertProjectInfo.mockResolvedValueOnce({
        success: false,
        error: 'Failed to save project information',
      })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Act
      const saving = result.current.save('New note', [])

      // Assert
      await expect(saving).rejects.toThrow('Failed to save project information')
    })

    test('should save note and links to server', async () => {
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: {
          note: 'Old note',
          comment: '',
          links: [],
        },
      })
      mockUpsertProjectInfo.mockResolvedValueOnce({
        success: true,
        data: {
          outcome: 'stored',
          note: 'New note content',
          links: [{ url: 'https://vercel.app', type: 'vercel' }],
          savedAt: 1798380000000,
        },
      })

      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      // Open modal first
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Save note with links
      const newLinks = [{ url: 'https://vercel.app', type: 'vercel' }]
      await act(async () => {
        await result.current.save('New note content', newLinks)
      })

      expect(mockUpsertProjectInfo).toHaveBeenCalledWith(
        'card-1',
        { note: 'New note content', links: newLinks },
        { note: 'Old note', links: [] },
      )
    })

    test('an answer to a save from before the dialog was opened again leaves its note alone', async () => {
      // Arrange
      mockGetProjectInfo.mockResolvedValue({
        success: true,
        data: { note: 'Old note', comment: '', links: [] },
      })
      const answer =
        Promise.withResolvers<Awaited<ReturnType<typeof upsertProjectInfo>>>()
      mockUpsertProjectInfo.mockReturnValueOnce(answer.promise)
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })
      act(() => {
        void result.current.save('Typed here', [])
      })

      // Act
      act(() => result.current.close())
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })
      await act(async () =>
        answer.resolve({
          success: true,
          data: {
            outcome: 'changed',
            note: 'Written in another tab',
            links: [],
            savedAt: 1798380000000,
          },
        }),
      )

      // Assert
      expect(result.current.initialNote).toBe('Old note')
    })

    test('starts the next save from the stored note when it was changed elsewhere', async () => {
      // Arrange
      mockGetProjectInfo.mockResolvedValueOnce({
        success: true,
        data: { note: 'Old note', comment: '', links: [] },
      })
      mockUpsertProjectInfo.mockResolvedValue({
        success: true,
        data: {
          outcome: 'changed',
          note: 'Written in another tab',
          links: [{ url: 'https://sentry.io', type: 'sentry' }],
          savedAt: 1798380000000,
        },
      })
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )
      await act(async () => {
        await result.current.open(toRepoCardId('card-1'))
      })

      // Act
      await act(async () => {
        await result.current.save('Typed here', [])
      })
      await act(async () => {
        await result.current.save('Typed here', [])
      })

      // Assert
      expect(result.current.isOpen).toBe(true)
      expect(mockUpsertProjectInfo).toHaveBeenLastCalledWith(
        'card-1',
        { note: 'Typed here', links: [] },
        {
          note: 'Written in another tab',
          links: [{ url: 'https://sentry.io', type: 'sentry' }],
        },
      )
    })

    test('should not save when no card is selected', async () => {
      const { result } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      await act(async () => {
        await result.current.save('Some note', [])
      })

      expect(mockUpsertProjectInfo).not.toHaveBeenCalled()
    })
  })

  describe('Memoization', () => {
    test('should maintain stable function references', () => {
      const { result, rerender } = renderHook(() =>
        useNoteModal({ repoCards: mockRepoCards }),
      )

      const initialOpen = result.current.open
      const initialClose = result.current.close
      const initialSave = result.current.save

      rerender()

      expect(result.current.open).toBe(initialOpen)
      expect(result.current.close).toBe(initialClose)
      expect(result.current.save).toBe(initialSave)
    })
  })
})
