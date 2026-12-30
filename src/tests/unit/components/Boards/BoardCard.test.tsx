/**
 * Unit Test: BoardCard Component
 *
 * Test targets:
 * - Callback handlers (handleRenameSuccess, handleDeleteSuccess, handleCloseRename)
 * - These are passed to child dialog components
 */

import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, describe, test, expect, vi, beforeEach } from 'vitest'

// Track callback invocations
const renameSuccessLog: Array<[string, string]> = []
const deleteSuccessLog: Array<string> = []
const closeRenameLog: number[] = []
const closeDeleteLog: number[] = []

// Mock the dialog components to allow direct callback testing
vi.mock('@/components/Boards/RenameBoardDialog', () => ({
  RenameBoardDialog: ({
    isOpen,
    onClose,
    onRenameSuccess,
    boardId,
  }: {
    isOpen: boolean
    onClose: () => void
    onRenameSuccess: (newName: string) => void
    boardId: string
  }) => {
    if (!isOpen) return null
    return (
      <div data-testid="rename-dialog">
        <button
          type="button"
          data-testid="rename-success-btn"
          onClick={() => {
            renameSuccessLog.push([boardId, 'New Test Name'])
            onRenameSuccess('New Test Name')
          }}
        >
          Rename Success
        </button>
        <button
          type="button"
          data-testid="rename-close-btn"
          onClick={() => {
            closeRenameLog.push(1)
            onClose()
          }}
        >
          Close
        </button>
      </div>
    )
  },
}))

vi.mock('@/components/Boards/DeleteBoardDialog', () => ({
  DeleteBoardDialog: ({
    isOpen,
    onClose,
    onDeleteSuccess,
    boardId,
  }: {
    isOpen: boolean
    onClose: () => void
    onDeleteSuccess: () => void
    boardId: string
  }) => {
    if (!isOpen) return null
    return (
      <div data-testid="delete-dialog">
        <button
          type="button"
          data-testid="delete-success-btn"
          onClick={() => {
            deleteSuccessLog.push(boardId)
            onDeleteSuccess()
          }}
        >
          Delete Success
        </button>
        <button
          type="button"
          data-testid="delete-close-btn"
          onClick={() => {
            closeDeleteLog.push(1)
            onClose()
          }}
        >
          Close
        </button>
      </div>
    )
  },
}))

// Mock server action
vi.mock('@/lib/actions/board-data', () => ({
  toggleBoardFavorite: vi.fn().mockResolvedValue({ success: true }),
}))

// Mock next/link
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode
    href: string
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

// Mock DropdownMenu to render content inline without portal
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dropdown-menu">{children}</div>
  ),
  DropdownMenuTrigger: ({
    children,
    asChild,
    ...props
  }: {
    children: React.ReactNode
    asChild?: boolean
  }) => <div {...props}>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dropdown-content">{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    onClick,
    className,
  }: {
    children: React.ReactNode
    onClick?: () => void
    className?: string
  }) => (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  ),
  DropdownMenuSeparator: () => <hr />,
}))

// Import after mocks
import { BoardCard } from '@/components/Boards/BoardCard'
import type { BoardSummary } from '@/components/Boards/summarize-boards'
import type { Tables } from '@/lib/supabase/types'

import { pagesTurnedOff } from '../../pages-turned-off'

type Board = Tables<'board'>

const createMockBoard = (overrides: Partial<Board> = {}): Board => ({
  id: 'board-1',
  name: 'Test Board',
  subtitle: null,
  user_id: 'user-1',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  settings: null,
  position: 0,
  is_favorite: false,
  ...overrides,
})

describe('BoardCard', () => {
  const mockOnRename = vi.fn()
  const mockOnDelete = vi.fn()
  const mockOnToggleFavorite = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    renameSuccessLog.length = 0
    deleteSuccessLog.length = 0
    closeRenameLog.length = 0
    closeDeleteLog.length = 0
  })

  describe('What is on the board', () => {
    const zoneOfTheTestRun = process.env.TZ

    // The card spells its date in the zone of the reader: noon UTC is the
    // next day already from UTC+12 on
    beforeEach(() => {
      process.env.TZ = 'UTC'
    })

    afterEach(() => {
      if (zoneOfTheTestRun === undefined) delete process.env.TZ
      else process.env.TZ = zoneOfTheTestRun
    })

    /** Renders a card made on January 1, 2024 with this summary. */
    const renderWithSummary = (summary?: BoardSummary) =>
      render(
        <BoardCard
          board={createMockBoard()}
          summary={summary}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
        />,
      )

    test('names the repositories, the last change and the columns that hold them', () => {
      // Act
      renderWithSummary({
        cardCount: 12,
        updatedAt: '2026-12-23T12:00:00Z',
        columns: [
          { id: 'web', name: 'web', color: '#8b7355', cardCount: 2 },
          { id: 'cli', name: 'CLI', color: null, cardCount: 10 },
        ],
      })

      // Assert
      expect(screen.getByText('12 repositories')).toBeVisible()
      expect(screen.getByText(/^Updated/).textContent).toBe(
        'Updated Dec 23, 2026',
      )
      expect(
        screen.getAllByRole('listitem').map((item) => item.textContent),
      ).toEqual(['web2', 'CLI10'])
    })

    test('names six columns and counts the rest', () => {
      // Act
      renderWithSummary({
        cardCount: 8,
        updatedAt: null,
        columns: Array.from({ length: 8 }, (_, index) => ({
          id: `column-${index}`,
          name: `Column ${index + 1}`,
          color: null,
          cardCount: 1,
        })),
      })

      // Assert
      expect(screen.getAllByRole('listitem')).toHaveLength(7)
      expect(screen.getByText('+2 more')).toBeVisible()
    })

    test('says so when the board is empty', () => {
      // Act
      renderWithSummary({ cardCount: 0, updatedAt: null, columns: [] })

      // Assert
      expect(screen.getByText('No repositories yet')).toBeVisible()
    })

    test('says what the date is when the counts could not be read', () => {
      // Act
      renderWithSummary(undefined)

      // Assert
      expect(screen.getByText(/Created/).textContent).toMatch(
        /^Created (Dec 31, 2023|Jan 1, 2024)$/,
      )
    })
  })

  describe('handleRenameSuccess callback', () => {
    test('should call onRename with boardId and newName when rename succeeds', async () => {
      const board = createMockBoard({ id: 'board-123' })
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Open rename dialog via dropdown
      const menuButton = screen.getByRole('button', {
        name: `Open menu for ${board.name}`,
      })
      fireEvent.click(menuButton)

      const renameMenuItem = screen.getByText('Rename')
      fireEvent.click(renameMenuItem)

      // Dialog should be visible
      expect(screen.getByTestId('rename-dialog')).toBeInTheDocument()

      // Trigger rename success callback
      const renameSuccessBtn = screen.getByTestId('rename-success-btn')
      fireEvent.click(renameSuccessBtn)

      // Verify onRename was called (line 72)
      expect(mockOnRename).toHaveBeenCalledWith('board-123', 'New Test Name')
    })
  })

  describe('handleDeleteSuccess callback', () => {
    test('should call onDelete with boardId when delete succeeds', async () => {
      const board = createMockBoard({ id: 'board-to-delete' })
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Open delete dialog via dropdown
      const menuButton = screen.getByRole('button', {
        name: `Open menu for ${board.name}`,
      })
      fireEvent.click(menuButton)

      const deleteMenuItem = screen.getByText('Delete')
      fireEvent.click(deleteMenuItem)

      // Dialog should be visible
      expect(screen.getByTestId('delete-dialog')).toBeInTheDocument()

      // Trigger delete success callback
      const deleteSuccessBtn = screen.getByTestId('delete-success-btn')
      fireEvent.click(deleteSuccessBtn)

      // Verify onDelete was called (line 78)
      expect(mockOnDelete).toHaveBeenCalledWith('board-to-delete')
    })
  })

  describe('handleCloseRename callback', () => {
    test('should close rename dialog when onClose is called', async () => {
      const board = createMockBoard()
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Open rename dialog
      const menuButton = screen.getByRole('button', {
        name: `Open menu for ${board.name}`,
      })
      fireEvent.click(menuButton)

      const renameMenuItem = screen.getByText('Rename')
      fireEvent.click(renameMenuItem)

      // Dialog should be visible
      expect(screen.getByTestId('rename-dialog')).toBeInTheDocument()

      // Trigger close callback (line 90)
      const closeBtn = screen.getByTestId('rename-close-btn')
      fireEvent.click(closeBtn)

      // Dialog should be closed
      expect(screen.queryByTestId('rename-dialog')).not.toBeInTheDocument()
    })
  })

  describe('handleCloseDelete callback', () => {
    test('should close delete dialog when onClose is called', async () => {
      const board = createMockBoard()
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Open delete dialog
      const menuButton = screen.getByRole('button', {
        name: `Open menu for ${board.name}`,
      })
      fireEvent.click(menuButton)

      const deleteMenuItem = screen.getByText('Delete')
      fireEvent.click(deleteMenuItem)

      // Dialog should be visible
      expect(screen.getByTestId('delete-dialog')).toBeInTheDocument()

      // Trigger close callback
      const closeBtn = screen.getByTestId('delete-close-btn')
      fireEvent.click(closeBtn)

      // Dialog should be closed
      expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument()
    })
  })

  describe('Favorite star', () => {
    test('shows the star of a board that is no favorite undimmed, so it can be seen where it is always on screen', () => {
      // Arrange
      const board = createMockBoard({ name: 'Side Projects' })

      // Act
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Assert: the muted color alone passes 3:1 on every theme, 70% of it
      // does not (board-card-star-contrast.test.ts)
      const star = screen.getByRole('button', {
        name: 'Add Side Projects to favorites',
      })
      expect(star).toHaveClass('text-muted-foreground')
      expect(star).not.toHaveClass('opacity-70')
    })

    // Value: protects=no star without the page that lists them, and the menu of the board stays; fails_when=the card forgets to ask, or loses more than the star; why_new=Favorites can be turned off; seam=the provider is given by hand; no_claim=that the favorite is kept, which is not touched
    test('is gone when Favorites is turned off', () => {
      // Act
      render(
        <BoardCard
          board={createMockBoard({ name: 'Side Projects', is_favorite: true })}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
        { wrapper: pagesTurnedOff('favorites') },
      )

      // Assert
      expect(
        screen.queryByRole('button', { name: /favorites$/ }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Open menu for Side Projects' }),
      ).toBeVisible()
    })

    test('the star of a favorite uses the favorite token', () => {
      // Arrange
      const board = createMockBoard({
        name: 'Side Projects',
        is_favorite: true,
      })

      // Act
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Assert
      const star = screen.getByRole('button', {
        name: 'Remove Side Projects from favorites',
      })
      expect(star).toHaveClass('text-favorite')
      expect(star).toHaveClass('hover:text-favorite')
    })

    test('still hides that star until the card is hovered where there is a mouse and a wide screen', () => {
      // Arrange
      const board = createMockBoard({ name: 'Side Projects' })

      // Act
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Assert
      expect(
        screen.getByRole('button', { name: 'Add Side Projects to favorites' }),
      ).toHaveClass(
        'md:pointer-fine:opacity-0',
        'md:pointer-fine:group-hover:opacity-100',
        'focus-visible:opacity-100',
      )
    })
  })

  describe('Heading outline', () => {
    // Value: protects=a board's name on the board list is a level-2 heading, the level right under the page title (h1); fails_when=the name goes back to h3 or stops being a heading; why_new=the board card tests find the card through its menu button, never through its heading; seam=none; no_claim=how a screen reader announces the outline (roles only)
    test('lists a board in the heading outline of the board list: its name is a level-2 heading', () => {
      // Arrange
      const board = createMockBoard({ name: 'Side Projects' })

      // Act
      render(
        <BoardCard
          board={board}
          onRename={mockOnRename}
          onDelete={mockOnDelete}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      )

      // Assert
      const heading = screen.getByRole('heading', {
        level: 2,
        name: 'Side Projects',
      })
      expect(heading).toBeVisible()
      expect(heading).toHaveClass('group-hover:text-link')
      expect(heading).not.toHaveClass('group-hover:text-primary')
    })
  })
})
