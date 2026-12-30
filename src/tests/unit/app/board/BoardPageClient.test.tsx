/**
 * Unit Test: BoardPageClient Component
 *
 * Test targets:
 * - Redux store hydration via useLayoutEffect
 * - Handler functions (removeFromBoard)
 * - Component rendering with mocked hooks
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import { BoardPageClient } from '@/app/board/[id]/BoardPageClient'
import type * as BoardServerSyncModule from '@/hooks/board/useBoardServerSync'
import { renameBoardDirect, updateBoardSubtitle } from '@/lib/actions/board'
import type * as BoardDataModule from '@/lib/actions/board-data'
import type { BoardInitialData } from '@/lib/actions/board-data'
import boardSlice, { setRepoCards } from '@/lib/redux/slices/boardSlice'
import boardSyncSlice, {
  boardRefreshRequested,
  trackBoardWrite,
} from '@/lib/redux/slices/boardSyncSlice'
import type { Board } from '@/lib/supabase/types'
import { toBoardId, toRepoCardId, toStatusListId } from '@/lib/types/brands'

// Mock dependencies
const mockPush = vi.fn()
const mockRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  unstable_isUnrecognizedActionError: (error: unknown) =>
    error instanceof Error && error.name === 'UnrecognizedActionError',
}))

const { mockGetBoardBundle, mockFetchBoardBundle } = vi.hoisted(() => ({
  mockGetBoardBundle: vi.fn(
    async (_boardId: string): Promise<unknown> => new Promise(() => undefined),
  ),
  mockFetchBoardBundle: vi.fn(
    async (_boardId: string): Promise<unknown> => new Promise(() => undefined),
  ),
}))

vi.mock('@/lib/actions/board-data', async () => {
  const actual = await vi.importActual<typeof BoardDataModule>(
    '@/lib/actions/board-data',
  )
  return {
    ...actual,
    getBoardBundle: async (boardId: string) => mockGetBoardBundle(boardId),
  }
})

vi.mock('@/lib/fetch-board-bundle', () => ({
  fetchBoardBundle: async (boardId: string) => mockFetchBoardBundle(boardId),
}))

// Mock Sentry
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/actions/board', () => ({
  renameBoardDirect: vi.fn(),
  updateBoardSubtitle: vi.fn(),
}))

// Mock toast
vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(() => 'loading-toast'),
    dismiss: vi.fn(),
  },
}))

const { mockRefreshBoard, mockRefreshCard } = vi.hoisted(() => ({
  mockRefreshBoard: vi.fn(),
  mockRefreshCard: vi.fn(),
}))
vi.mock('@/lib/actions/refresh-metadata', () => ({
  refreshBoardMetadata: mockRefreshBoard,
  refreshCardMetadata: mockRefreshCard,
}))

// Mock server actions
const mockDeleteRepoCard = vi.fn()
vi.mock('@/lib/actions/repo-cards', () => ({
  deleteRepoCard: (...args: unknown[]) => mockDeleteRepoCard(...args),
}))

// Mock hooks with minimal implementations. useBoardServerSync is the real
// one: it is what puts the page data into the store.
vi.mock('@/hooks/board', async () => ({
  useBoardServerSync: (
    await vi.importActual<typeof BoardServerSyncModule>(
      '@/hooks/board/useBoardServerSync',
    )
  ).useBoardServerSync,
  useBoardSettings: () => ({
    isOpen: false,
    displayName: 'Test Board',
    displaySubtitle: '',
    showSubtitle: true,
    cardDisplaySettings: { showStars: true, showLanguage: true },
    open: vi.fn(),
    close: vi.fn(),
    handleRenameSuccess: vi.fn(),
    handleSubtitleChange: vi.fn(),
    handleCardDisplayChange: vi.fn(),
  }),
  useStatusListDialog: () => ({
    isOpen: false,
    mode: 'create' as const,
    selectedStatus: null,
    isDeleteConfirmOpen: false,
    pendingDeleteStatusTitle: '',
    openCreate: vi.fn(),
    openEdit: vi.fn(),
    close: vi.fn(),
    save: vi.fn(),
    requestDelete: vi.fn(),
    cancelDelete: vi.fn(),
    confirmDelete: vi.fn(),
    setDeleteConfirmOpen: vi.fn(),
  }),
  useNoteModal: () => ({
    isOpen: false,
    cardId: null,
    initialNote: null,
    cardTitle: '',
    open: vi.fn(),
    close: vi.fn(),
    save: vi.fn(),
  }),
  useAddRepositoryCombobox: () => ({
    isOpen: false,
    statusId: null,
    handleOpenChange: vi.fn(),
    openForStatus: vi.fn(),
  }),
  useOptimisticCardAction: () => ({
    executeCardAction: vi.fn(),
  }),
  useRevealLinkedCard: (): void => {},
}))

// Mock child components
vi.mock('@/components/Board/KanbanBoard', () => ({
  KanbanBoard: vi.fn(
    ({
      boardId,
      onRefresh,
    }: {
      boardId: string
      onRefresh: (cardId: string) => void
    }) => (
      <div data-testid="kanban-board">
        KanbanBoard: {boardId}
        <button onClick={() => onRefresh('card-1')}>Refresh card-1</button>
      </div>
    ),
  ),
}))

vi.mock('@/components/Board/AddRepositoryCombobox', () => ({
  AddRepositoryCombobox: vi.fn(() => (
    <div data-testid="add-repo-combobox">AddRepositoryCombobox</div>
  )),
}))

vi.mock('@/components/Modals/NoteModal', () => ({
  NoteModal: vi.fn(() => <div data-testid="note-modal">NoteModal</div>),
}))

vi.mock('@/components/Modals/StatusListDialog', () => ({
  StatusListDialog: vi.fn(() => (
    <div data-testid="status-list-dialog">StatusListDialog</div>
  )),
}))

vi.mock('@/components/Boards/BoardSettingsDialog', () => ({
  BoardSettingsDialog: vi.fn(() => (
    <div data-testid="board-settings-dialog">BoardSettingsDialog</div>
  )),
}))

/**
 * Create a mock Redux store
 */
function createMockStore() {
  return configureStore({
    reducer: {
      board: boardSlice,
      boardSync: boardSyncSlice,
    },
    preloadedState: {
      board: {
        statusLists: [],
        repoCards: [],
      },
    },
  })
}

/**
 * Create a mock Board object
 */
function createMockBoard(overrides?: Partial<Board>): Board {
  return {
    id: 'board-1',
    name: 'Test Board',
    subtitle: null,
    user_id: 'user-1',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    is_favorite: false,
    settings: null,
    position: 0,
    ...overrides,
  }
}

/**
 * Create mock initial data
 */
function createMockInitialData(
  overrides?: Partial<BoardInitialData>,
): BoardInitialData {
  return {
    statusLists: [
      {
        id: toStatusListId('status-1'),
        title: 'To Do',
        boardId: toBoardId('board-1'),
        gridRow: 0,
        gridCol: 0,
        color: '#6366f1',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
      {
        id: toStatusListId('status-2'),
        title: 'Done',
        boardId: toBoardId('board-1'),
        gridRow: 0,
        gridCol: 1,
        color: '#22c55e',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ],
    repoCards: [
      {
        id: toRepoCardId('card-1'),
        title: 'octocat/repo1',
        description: 'Test repo',
        statusId: toStatusListId('status-1'),
        boardId: toBoardId('board-1'),
        repoOwner: 'octocat',
        repoName: 'repo1',
        order: 0,
        meta: {},
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ],
    comments: {},
    v1Plans: {},
    websiteLinks: {},
    ...overrides,
  }
}

describe('BoardPageClient Component', () => {
  let store: ReturnType<typeof createMockStore>

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    store = createMockStore()
  })

  describe('Rendering', () => {
    test('should render the board page with header and board name', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        expect(screen.getByText('Test Board')).toBeInTheDocument()
      })
    })

    // Value: protects=Board Settings, Copy Link and Refresh from GitHub can be found; fails_when=one of them is lost on its way from the header into the menu; why_new=each was a button of its own; seam=none; no_claim=what each does (own tests)
    test('offers Board Settings, Copy Link and Refresh from GitHub under Board options', async () => {
      // Arrange
      render(
        <Provider store={store}>
          <BoardPageClient
            board={createMockBoard()}
            initialData={createMockInitialData()}
          />
        </Provider>,
      )

      // Act
      await userEvent.click(
        screen.getByRole('button', { name: 'Board options' }),
      )

      // Assert
      expect(
        screen.getAllByRole('menuitem').map((item) => item.textContent),
      ).toEqual(['Board Settings', 'Copy Link', 'Refresh from GitHub'])
    })

    test('should render Add Column button', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Add Column/i }),
        ).toBeInTheDocument()
      })
    })

    test('should render KanbanBoard component', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        expect(screen.getByTestId('kanban-board')).toBeInTheDocument()
      })
    })
  })

  describe('Redux Hydration', () => {
    test('should hydrate Redux store with initial status lists', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        const state = store.getState()
        expect(state.board.statusLists).toHaveLength(2)
        expect(state.board.statusLists[0]?.title).toBe('To Do')
        expect(state.board.statusLists[1]?.title).toBe('Done')
      })
    })

    test('should hydrate Redux store with initial repo cards', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        const state = store.getState()
        expect(state.board.repoCards).toHaveLength(1)
        expect(state.board.repoCards[0]?.repoName).toBe('repo1')
      })
    })

    test('shows the cards and columns the server sends when the board is fetched again', async () => {
      // Arrange: the board is on screen with the first server snapshot, and a
      // failed save asks for a fresh copy
      const board = createMockBoard()
      const refreshedInitialData = createMockInitialData({
        statusLists: [],
        repoCards: [],
      })
      mockGetBoardBundle.mockResolvedValueOnce({
        board,
        statusLists: refreshedInitialData.statusLists,
        repoCards: refreshedInitialData.repoCards,
        comments: {},
        v1Plans: {},
        websiteLinks: {},
      })
      render(
        <Provider store={store}>
          <BoardPageClient
            board={board}
            initialData={createMockInitialData()}
          />
        </Provider>,
      )
      await waitFor(() => {
        expect(store.getState().board.repoCards).toHaveLength(1)
      })

      // Act
      act(() => {
        store.dispatch(boardRefreshRequested())
      })

      // Assert: the store follows the server, without a new page
      await waitFor(() => {
        expect(store.getState().board.repoCards).toEqual([])
      })
      expect(store.getState().board.statusLists).toEqual([])
      expect(mockGetBoardBundle).toHaveBeenCalledTimes(1)
      expect(mockRefresh).not.toHaveBeenCalled()
    })

    test('keeps a card the user moved while the board was being fetched again', async () => {
      // Arrange: the board is on screen and a fetch is on its way
      const board = createMockBoard()
      const firstInitialData = createMockInitialData()
      let answerFetch: (bundle: unknown) => void = () => undefined
      mockGetBoardBundle.mockImplementationOnce(
        async () =>
          new Promise((resolve) => {
            answerFetch = resolve
          }),
      )
      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={firstInitialData} />
        </Provider>,
      )
      await waitFor(() => {
        expect(store.getState().board.repoCards).toHaveLength(1)
      })
      act(() => {
        store.dispatch(boardRefreshRequested())
      })
      await waitFor(() => {
        expect(mockGetBoardBundle).toHaveBeenCalledTimes(1)
      })
      // The user drags the card to Done; the save has not come back yet
      const cardInDone = {
        ...firstInitialData.repoCards[0]!,
        statusId: toStatusListId('status-2'),
      }
      act(() => {
        store.dispatch(setRepoCards([cardInDone]))
        void trackBoardWrite(store.dispatch, new Promise<void>(() => undefined))
      })

      // Act: the fetch answers with the card where it was before the drag
      await act(async () => {
        answerFetch({
          board,
          statusLists: firstInitialData.statusLists,
          repoCards: firstInitialData.repoCards,
          comments: {},
          v1Plans: {},
          websiteLinks: {},
        })
      })

      // Assert: the card stays where the user put it
      expect(store.getState().board.repoCards).toEqual([cardInDone])
    })
  })

  describe('Dialogs and Modals', () => {
    test('should render StatusListDialog', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        expect(screen.getByTestId('status-list-dialog')).toBeInTheDocument()
      })
    })

    test('should render BoardSettingsDialog', async () => {
      const board = createMockBoard()
      const initialData = createMockInitialData()

      render(
        <Provider store={store}>
          <BoardPageClient board={board} initialData={initialData} />
        </Provider>,
      )

      await waitFor(() => {
        expect(screen.getByTestId('board-settings-dialog')).toBeInTheDocument()
      })
    })
  })
})

describe('BoardPageClient Empty State', () => {
  let store: ReturnType<typeof createMockStore>

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    store = createMockStore()
  })

  test('should handle empty status lists', async () => {
    const board = createMockBoard()
    const initialData = createMockInitialData({
      statusLists: [],
      repoCards: [],
    })

    render(
      <Provider store={store}>
        <BoardPageClient board={board} initialData={initialData} />
      </Provider>,
    )

    await waitFor(() => {
      const state = store.getState()
      expect(state.board.statusLists).toHaveLength(0)
      expect(state.board.repoCards).toHaveLength(0)
    })
  })
})

describe('BoardPageClient Board Settings', () => {
  let store: ReturnType<typeof createMockStore>

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    store = createMockStore()
  })

  test('should render board with custom settings', async () => {
    const board = createMockBoard({
      settings: {
        cardDisplay: {
          showStars: false,
          showLanguage: false,
        },
      },
    })
    const initialData = createMockInitialData()

    render(
      <Provider store={store}>
        <BoardPageClient board={board} initialData={initialData} />
      </Provider>,
    )

    // Component should render
    await waitFor(() => {
      expect(screen.getByTestId('kanban-board')).toBeInTheDocument()
    })
  })
})

describe('BoardPageClient title and subtitle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  // Value: protects=a text of the header that was not saved is not shown as if it were, and the user reads why; fails_when=the board goes to error.tsx, or the old text is back without a word, as it was; why_new=issue #490, seen for the boards page; seam=the actions are stand-ins; no_claim=the keys of the field
  test.each([
    ['board-title', 'Test Board', renameBoardDirect],
    ['board-subtitle', 'Add a subtitle...', updateBoardSubtitle],
  ] as const)(
    'the %s goes back when its request breaks off, and the user is told',
    async (testId, stored, action) => {
      // Arrange
      vi.mocked(action).mockRejectedValue(new TypeError('Failed to fetch'))
      render(
        <Provider store={createMockStore()}>
          <BoardPageClient
            board={createMockBoard()}
            initialData={createMockInitialData()}
          />
        </Provider>,
      )
      fireEvent.click(await screen.findByTestId(testId))
      const field = screen.getByRole('textbox')
      fireEvent.change(field, { target: { value: 'New words' } })

      // Act
      fireEvent.keyDown(field, { key: 'Enter' })

      // Assert
      await waitFor(() =>
        expect(screen.getByTestId(testId)).toHaveTextContent(stored),
      )
      expect(action).toHaveBeenCalledExactlyOnceWith('board-1', 'New words')
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to save the change',
        expect.objectContaining({
          action: { label: 'Reload page', onClick: expect.any(Function) },
        }),
      )
    },
  )
})

describe('BoardPageClient Copy Link', () => {
  let store: ReturnType<typeof createMockStore>
  let originalLocation: Location
  const writeToClipboard = vi.fn(async (_text: string): Promise<void> => {})

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    store = createMockStore()
    // The page is open at the board's own address
    originalLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        ...originalLocation,
        origin: 'https://gitbox.example',
        href: 'https://gitbox.example/board/board-1',
      },
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeToClipboard },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    })
  })

  test('copies the board address and says only the account that owns the board can open it', async () => {
    // Arrange
    render(
      <Provider store={store}>
        <BoardPageClient
          board={createMockBoard()}
          initialData={createMockInitialData()}
        />
      </Provider>,
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Board options' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Copy Link' }))

    // Assert
    expect(writeToClipboard).toHaveBeenCalledWith(
      'https://gitbox.example/board/board-1',
    )
    expect(toast.success).toHaveBeenCalledWith('Link copied!', {
      description: 'Only the account that owns this board can open it.',
    })
  })

  // Value: protects=Copy Link hands out the board, not the card a link revealed; fails_when=the copied address is the address bar again, which keeps ?card=<id> after the card was revealed; why_new=the other case opens the page without a query; seam=none; no_claim=how the card is revealed (linked-card tests cover it)
  test('copies the board address without the card query of the address bar', async () => {
    // Arrange: the page was opened from a link to one of its cards
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        ...originalLocation,
        origin: 'https://gitbox.example',
        href: 'https://gitbox.example/board/board-1?card=card-9',
      },
    })
    render(
      <Provider store={store}>
        <BoardPageClient
          board={createMockBoard()}
          initialData={createMockInitialData()}
        />
      </Provider>,
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Board options' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Copy Link' }))

    // Assert
    expect(writeToClipboard).toHaveBeenCalledWith(
      'https://gitbox.example/board/board-1',
    )
  })
})

describe('BoardPageClient, when GitHub refuses the token during a refresh', () => {
  const NEXT_STEP = 'Sign in again, then choose Refresh from GitHub once more.'

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  /** Shows the board and chooses Refresh from GitHub under Board options. */
  async function refreshTheBoard(): Promise<void> {
    render(
      <Provider store={createMockStore()}>
        <BoardPageClient
          board={createMockBoard()}
          initialData={createMockInitialData()}
        />
      </Provider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Board options' }))
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Refresh from GitHub' }),
    )
  }

  test('says that the sign-in has expired and offers to sign in again', async () => {
    // Arrange
    mockRefreshBoard.mockResolvedValue({
      success: true,
      data: {
        updated: [],
        failed: [{ id: 'card-1', reason: 'sign-in-needed' }],
        remaining: 0,
      },
    })

    // Act
    await refreshTheBoard()

    // Assert
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'Your GitHub sign-in has expired',
        expect.objectContaining({
          description: NEXT_STEP,
          action: expect.objectContaining({ label: 'Sign in again' }),
        }),
      )
    })
    expect(toast.success).not.toHaveBeenCalled()
  })

  test('says how many cards were read before the token was refused', async () => {
    // Arrange
    mockRefreshBoard.mockResolvedValue({
      success: true,
      data: {
        updated: [{ id: 'card-1', description: 'New text', meta: {} }],
        failed: [
          { id: 'card-2', reason: 'sign-in-needed' },
          { id: 'card-3', reason: 'sign-in-needed' },
        ],
        remaining: 0,
      },
    })

    // Act
    await refreshTheBoard()

    // Assert
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'Your GitHub sign-in has expired',
        expect.objectContaining({
          description: `Refreshed 1 card from GitHub. 2 could not be read. ${NEXT_STEP}`,
        }),
      )
    })
  })

  test('keeps the text for a board GitHub did not answer about', async () => {
    // Arrange
    mockRefreshBoard.mockResolvedValue({
      success: true,
      data: {
        updated: [],
        failed: [{ id: 'card-1', reason: 'unavailable' }],
        remaining: 0,
      },
    })

    // Act
    await refreshTheBoard()

    // Assert
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'No card could be read from GitHub.',
      )
    })
  })

  test('says it for one card too, in place of the notice that it is refreshing', async () => {
    // Arrange
    mockRefreshCard.mockResolvedValue({
      success: false,
      error: 'Your GitHub sign-in has expired. Sign in again.',
      errorCode: 'GITHUB_SIGN_IN_NEEDED',
    })
    render(
      <Provider store={createMockStore()}>
        <BoardPageClient
          board={createMockBoard()}
          initialData={createMockInitialData()}
        />
      </Provider>,
    )

    // Act
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh card-1' }),
    )

    // Assert
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'Your GitHub sign-in has expired',
        expect.objectContaining({ description: NEXT_STEP }),
      )
    })
    expect(toast.dismiss).toHaveBeenCalledWith('loading-toast')
  })
})
