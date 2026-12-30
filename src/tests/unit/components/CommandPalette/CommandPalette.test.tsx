/**
 * Unit Test: CommandPalette Component
 *
 * Test targets:
 * - Opening/closing via ⌘K keyboard shortcut
 * - Search filtering of commands
 * - Keyboard navigation (ArrowUp/ArrowDown/Enter)
 * - Command execution
 * - What an empty, a cut and a failed search says
 * - Opened from the sidebar, and the focus handed back
 * - Category grouping display
 * - Escape key and backdrop click to close
 */

import {
  render as renderAlone,
  screen,
  fireEvent,
  waitFor,
  act,
  type RenderResult,
} from '@testing-library/react'
import type { ReactElement } from 'react'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { CommandPalette } from '@/components/CommandPalette/CommandPalette'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { signOut } from '@/lib/actions/auth'
import { getUserRepoPlacements } from '@/lib/actions/board-data'
import type { BoardPlacement } from '@/lib/actions/repo-card-duplicates'
import { openCommandPalette } from '@/lib/events'
import { isOverlayOpen } from '@/lib/utils/is-overlay-open'

import { pagesTurnedOff } from '../../pages-turned-off'

/** The palette asks the store which pages are off: none, unless a test says so. */
const render = (ui: ReactElement): RenderResult =>
  renderAlone(ui, { wrapper: pagesTurnedOff() })

// Mock next/navigation
const mockPush = vi.fn()
const router = { push: mockPush }
let currentPath = '/boards'
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => currentPath,
}))

// Mock framer-motion to avoid animation complexities in tests
vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      ...props
    }: React.PropsWithChildren<Record<string, unknown>>) => (
      <div {...filterDomProps(props)}>{children}</div>
    ),
  },
  m: {
    div: ({
      children,
      ...props
    }: React.PropsWithChildren<Record<string, unknown>>) => (
      <div {...filterDomProps(props)}>{children}</div>
    ),
  },
  LazyMotion: ({ children }: React.PropsWithChildren): React.ReactNode =>
    children,
  domAnimation: {},
  AnimatePresence: ({ children }: React.PropsWithChildren): React.ReactNode =>
    children,
  useReducedMotion: () => false,
}))

// Mock server actions
vi.mock('@/lib/actions/auth', () => ({
  signOut: vi.fn(),
}))

vi.mock('@/lib/actions/board-data', () => ({
  getUserRepoPlacements: vi.fn(async () => ({
    success: true,
    data: { placements: [], isAllowedOnSeveralBoards: false },
  })),
}))

/**
 * Filter out non-DOM props from framer-motion mock to avoid React warnings.
 * @param props - Props object to filter
 * @returns Object with only valid DOM attributes
 */
function filterDomProps(
  props: Record<string, unknown>,
): Record<string, unknown> {
  const { initial, animate, exit, transition, ...domProps } = props
  return domProps
}

/**
 * Helper to open the command palette via ⌘K.
 */
function openPalette(): void {
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
}

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getUserRepoPlacements).mockResolvedValue({
      success: true,
      data: { placements: [], isAllowedOnSeveralBoards: false },
    })
  })

  describe('Opening/Closing', () => {
    test('should not be visible initially', () => {
      render(<CommandPalette />)

      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })

    // Value: protects=what is typed into a dialog is not lost to a palette that takes no key; fails_when=⌘K opens it over a dialog or a menu of Radix, or stays dead once that is closed; why_new=seen on 2026-12-31 over Rename Board (issue #492); seam=none; no_claim=the focus, which only a browser has
    test('⌘K opens nothing over a dialog or a menu, and answers again after it', () => {
      // Arrange
      const layers = (openLayer: 'dialog' | 'menu' | null): ReactElement => (
        <>
          <CommandPalette />
          <Dialog open={openLayer === 'dialog'}>
            <DialogContent>
              <DialogTitle>Rename Board</DialogTitle>
              <DialogDescription>Enter a new name.</DialogDescription>
            </DialogContent>
          </Dialog>
          <DropdownMenu open={openLayer === 'menu'}>
            <DropdownMenuTrigger>Options</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Rename</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )
      const { rerender } = render(layers('dialog'))
      expect(screen.getByRole('dialog', { name: 'Rename Board' })).toBeVisible()

      // Act and assert
      openPalette()
      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()

      rerender(layers('menu'))
      expect(screen.getByRole('menu')).toBeVisible()
      openPalette()
      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()

      rerender(layers(null))
      openPalette()
      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeVisible()
    })

    test('should open when ⌘K is pressed', () => {
      render(<CommandPalette />)

      openPalette()

      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeInTheDocument()
    })

    // Value: protects=no command leads to a page the user has turned off, and Boards is always reached; fails_when=a command forgets to ask, or "Go to Boards" goes with its row; why_new=pages can be turned off; seam=the store is filled by hand; no_claim=a page without the sidebar, where the palette knows of none
    test('has no command for a page that is turned off, and keeps Go to Boards', () => {
      // Arrange
      renderAlone(<CommandPalette />, {
        wrapper: pagesTurnedOff('inbox', 'focus', 'cockpit', 'vigil', 'boards'),
      })

      // Act
      openPalette()

      // Assert
      expect(
        screen
          .getAllByRole('button', { name: /^Go to/ })
          .map((command) => command.textContent),
      ).toEqual([
        expect.stringMatching(/^Go to Boards/),
        expect.stringMatching(/^Go to Settings/),
      ])
    })

    // Value: protects=Z does not undo a drag on the board behind the open command palette; fails_when=the palette loses the mark that tells the guard it is a layer (it has no role that would); why_new=the tests of the guard put elements with a role into the page by hand and never render the palette; seam=framer-motion (mocked for this file, it passes the attribute on as the real one does); no_claim=that Z does nothing while a layer is open, which useKanbanUndo.test.tsx checks
    test('counts as a layer over the page while it is open, and as none before', () => {
      // Arrange
      render(<CommandPalette />)
      expect(isOverlayOpen()).toBe(false)

      // Act
      openPalette()

      // Assert
      expect(isOverlayOpen()).toBe(true)
    })

    test('should open when Ctrl+K is pressed', () => {
      render(<CommandPalette />)

      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeInTheDocument()
    })

    test('should close when Escape is pressed', () => {
      render(<CommandPalette />)

      openPalette()
      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeInTheDocument()

      fireEvent.keyDown(window, { key: 'Escape' })

      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })

    test('should toggle on repeated ⌘K presses', () => {
      render(<CommandPalette />)

      openPalette()
      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeInTheDocument()

      openPalette()
      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })

    test('should close when backdrop is clicked', () => {
      render(<CommandPalette />)

      openPalette()
      expect(
        screen.getByPlaceholderText('Find a repository or command'),
      ).toBeInTheDocument()

      const backdrop = screen.getByTestId('command-palette-backdrop')
      fireEvent.click(backdrop)

      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })
  })

  describe('Command Display', () => {
    test('should display all command categories', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('Navigation')).toBeInTheDocument()
      expect(screen.getByText('Actions')).toBeInTheDocument()
      expect(screen.getByText('Settings')).toBeInTheDocument()
    })

    test('should display navigation commands', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('Go to Boards')).toBeInTheDocument()
      expect(screen.getByText('Go to Settings')).toBeInTheDocument()
    })

    test('"Go to Repository Inbox" opens that page', () => {
      // Arrange
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.click(screen.getByText('Go to Repository Inbox'))

      // Assert
      expect(mockPush).toHaveBeenCalledExactlyOnceWith('/inbox')
    })

    test('"Go to Focus Board" opens that page', () => {
      // Arrange
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.click(screen.getByText('Go to Focus Board'))

      // Assert
      expect(mockPush).toHaveBeenCalledExactlyOnceWith('/focus')
    })

    // Value: protects=the palette leads to Vigil; fails_when=the command is missing or leads elsewhere; why_new=new page; seam=the router; no_claim=none beyond protects
    test('"Go to Vigil" opens that page', () => {
      // Arrange
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.click(screen.getByText('Go to Vigil'))

      // Assert
      expect(mockPush).toHaveBeenCalledExactlyOnceWith('/vigil')
    })

    test('should display action commands', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('Create New Board')).toBeInTheDocument()
    })

    test('should display settings commands', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
      expect(screen.getByText('Help & Documentation')).toBeInTheDocument()
      expect(screen.getByText('Sign Out')).toBeInTheDocument()
    })

    test('should display keyboard shortcuts on commands', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('G B')).toBeInTheDocument()
      expect(screen.getByText('G S')).toBeInTheDocument()
      expect(screen.getByText('N')).toBeInTheDocument()
    })

    test('should display ESC hint', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('ESC')).toBeInTheDocument()
    })

    test('should display footer navigation hints', () => {
      render(<CommandPalette />)

      openPalette()

      expect(screen.getByText('Navigate')).toBeInTheDocument()
      expect(screen.getByText('Select')).toBeInTheDocument()
      expect(screen.getByText('Close')).toBeInTheDocument()
    })
  })

  describe('Search Filtering', () => {
    test('should filter commands by search text', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'board' } })

      expect(screen.getByText('Go to Boards')).toBeInTheDocument()
      expect(screen.getByText('Create New Board')).toBeInTheDocument()
      expect(screen.queryByText('Go to Settings')).not.toBeInTheDocument()
    })

    test('should show "No repositories or commands found" when search has no matches', async () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'xyznonexistent' } })

      expect(
        await screen.findByText('No repositories or commands found'),
      ).toBeVisible()
    })

    test('should be case-insensitive', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'SETTINGS' } })

      expect(screen.getByText('Go to Settings')).toBeInTheDocument()
    })

    test('should reset search when reopened', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'board' } })

      // Close and reopen
      fireEvent.keyDown(window, { key: 'Escape' })
      openPalette()

      const newInput = screen.getByPlaceholderText(
        'Find a repository or command',
      )
      expect(newInput).toHaveValue('')
    })
  })

  describe('Keyboard Navigation', () => {
    test('should navigate down with ArrowDown', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // First item should be selected by default (index 0)
      const firstButton = screen.getByText('Go to Boards').closest('button')!
      expect(firstButton.className).toContain('bg-primary')

      // Press ArrowDown to select next
      fireEvent.keyDown(input, { key: 'ArrowDown' })

      const secondButton = screen
        .getByText('Go to Repository Inbox')
        .closest('button')!
      expect(secondButton.className).toContain('bg-primary')
    })

    test('should navigate up with ArrowUp', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Move down first
      fireEvent.keyDown(input, { key: 'ArrowDown' })

      // Then up
      fireEvent.keyDown(input, { key: 'ArrowUp' })

      const firstButton = screen.getByText('Go to Boards').closest('button')!
      expect(firstButton.className).toContain('bg-primary')
    })

    test('should wrap around at the bottom', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Get all buttons to know the total count
      const allButtons = screen
        .getAllByRole('button')
        .filter((btn) => btn.hasAttribute('data-index'))
      expect(allButtons).toHaveLength(10)

      // Press ArrowDown enough times to wrap around
      for (let i = 0; i < allButtons.length; i++) {
        fireEvent.keyDown(input, { key: 'ArrowDown' })
      }

      // Should be back at the first item
      const firstButton = screen.getByText('Go to Boards').closest('button')!
      expect(firstButton.className).toContain('bg-primary')
    })

    test('should wrap around at the top', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Press ArrowUp from first item should wrap to last
      fireEvent.keyDown(input, { key: 'ArrowUp' })

      const lastButton = screen.getByText('Sign Out').closest('button')!
      expect(lastButton.className).toContain('bg-primary')
    })
  })

  describe('Command Execution', () => {
    test('should navigate to /boards when "Go to Boards" is executed', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // First command is selected by default, press Enter
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(mockPush).toHaveBeenCalledWith('/boards')
    })

    test('should navigate to /settings when "Go to Settings" is clicked', () => {
      render(<CommandPalette />)

      openPalette()
      const button = screen.getByText('Go to Settings').closest('button')!
      fireEvent.click(button)

      expect(mockPush).toHaveBeenCalledWith('/settings')
    })

    test('should navigate to /boards/new when "Create New Board" is clicked', () => {
      render(<CommandPalette />)

      openPalette()
      const button = screen.getByText('Create New Board').closest('button')!
      fireEvent.click(button)

      expect(mockPush).toHaveBeenCalledWith('/boards/new')
    })

    test('should close palette after command execution via click', () => {
      render(<CommandPalette />)

      openPalette()
      const button = screen.getByText('Go to Boards').closest('button')!
      fireEvent.click(button)

      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })

    test('should close palette after command execution via Enter', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).not.toBeInTheDocument()
    })

    test('should navigate to /settings when "Go to Settings" is executed via keyboard', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Sixth, after the boards and the four pages over all boards
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(mockPush).toHaveBeenCalledWith('/settings')
    })
  })

  describe('Search + Keyboard Interaction', () => {
    test('should reset selection index when search changes', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Navigate down
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })

      // Type search — should reset to index 0
      fireEvent.change(input, { target: { value: 'sign' } })

      // "Sign Out" should be the only result and selected
      const signOutButton = screen.getByText('Sign Out').closest('button')!
      expect(signOutButton.className).toContain('bg-primary')
    })

    // Value: protects=Sign Out of the palette signs out; fails_when=the command closes the palette and does nothing; why_new=it goes through the function all three share now (issue #491); seam=the action is a stand-in; no_claim=what is said when it fails (sign-out-of-this-browser.test.ts)
    test('Sign Out signs the user out', async () => {
      render(<CommandPalette />)
      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'sign' } })

      fireEvent.keyDown(input, { key: 'Enter' })

      await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    })

    test('should execute filtered command on Enter', () => {
      render(<CommandPalette />)

      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Search for settings
      fireEvent.change(input, { target: { value: 'settings' } })
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(mockPush).toHaveBeenCalledWith('/settings')
    })
  })

  describe('Repository search', () => {
    const gitbox = {
      identifier: 'laststance/gitbox' as const,
      boardId: 'board-1',
      boardName: 'Work Projects',
      cardId: '00000000-0000-4000-8000-0000000000c2',
      githubRepoId: 42,
    }

    beforeEach(() => {
      vi.mocked(getUserRepoPlacements).mockResolvedValue({
        success: true,
        data: { placements: [gitbox], isAllowedOnSeveralBoards: false },
      })
    })

    // Value: protects=an empty palette stays the command list, and a matching name opens that card's board; fails_when=every repository is listed before a search, or Enter stays on a command; why_new=the palette had no repository search; seam=none; no_claim=the board scrolling to the card (useRevealLinkedCard)
    test('opens the board of a repository whose name matches the search', async () => {
      // Arrange
      render(<CommandPalette />)
      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')

      // Act
      expect(screen.queryByText('laststance/gitbox')).toBeNull()
      fireEvent.change(input, { target: { value: 'gitbox' } })

      // Assert
      await waitFor(() => {
        expect(screen.getByText('laststance/gitbox')).toBeVisible()
      })
      expect(screen.getByText('Work Projects')).toBeVisible()
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(mockPush).toHaveBeenCalledWith(
        '/board/board-1?card=00000000-0000-4000-8000-0000000000c2',
      )
      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).toBeNull()
    })

    // Value: protects=Enter runs the command the user highlighted when repositories arrive late; fails_when=the arriving repository takes that row and Enter opens it instead; why_new=placements load after the palette is open; seam=none; no_claim=arrow keys after the list has settled
    test('keeps Go to Settings selected when a matching repository arrives', async () => {
      // Arrange
      let resolvePlacements: (
        result: Awaited<ReturnType<typeof getUserRepoPlacements>>,
      ) => void = () => {}
      vi.mocked(getUserRepoPlacements).mockImplementation(
        async () =>
          new Promise((resolve) => {
            resolvePlacements = resolve
          }),
      )
      render(<CommandPalette />)
      openPalette()
      const input = screen.getByPlaceholderText('Find a repository or command')
      fireEvent.change(input, { target: { value: 'settings' } })

      // Act
      await act(async () => {
        resolvePlacements({
          success: true,
          data: {
            placements: [
              {
                ...gitbox,
                boardName: 'Settings Archive',
              },
            ],
            isAllowedOnSeveralBoards: false,
          },
        })
      })

      // Assert
      expect(screen.getByText('laststance/gitbox')).toBeVisible()
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(mockPush).toHaveBeenCalledWith('/settings')
    })

    // Value: protects=reopening the palette does not offer the previous repositories while the new load is still running; fails_when=a card that moved can still be opened from the old list; why_new=placements stay in memory between openings; seam=none; no_claim=a failure before the first list arrives
    test('does not offer the previous repositories while a new load is running', async () => {
      // Arrange
      const pending: Array<
        (result: Awaited<ReturnType<typeof getUserRepoPlacements>>) => void
      > = []
      vi.mocked(getUserRepoPlacements).mockImplementation(
        async () =>
          new Promise((resolve) => {
            pending.push(resolve)
          }),
      )
      render(<CommandPalette />)
      openPalette()
      await act(async () => {
        pending[0]?.({
          success: true,
          data: { placements: [gitbox], isAllowedOnSeveralBoards: false },
        })
      })
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        {
          target: { value: 'gitbox' },
        },
      )
      expect(screen.getByText('laststance/gitbox')).toBeVisible()
      fireEvent.keyDown(window, { key: 'Escape' })
      openPalette()

      // Act: search again before the new load answers
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        {
          target: { value: 'gitbox' },
        },
      )

      // Assert
      expect(screen.queryByText('laststance/gitbox')).toBeNull()
      expect(screen.getByText('Loading repositories…')).toBeVisible()
    })

    // Value: protects=the command list stays usable when the repository request rejects; fails_when=the rejection is unhandled or the palette stays stuck loading; why_new=only a returned failure was handled; seam=none; no_claim=a rejection after the palette has closed
    test('leaves the commands usable when loading repositories fails on the way', async () => {
      // Arrange
      vi.mocked(getUserRepoPlacements).mockRejectedValue(new Error('network'))
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        {
          target: { value: 'gitbox' },
        },
      )

      // Assert
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          'Your repositories could not be loaded. Close the search and open it again.',
        )
      })
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        { target: { value: 'settings' } },
      )
      expect(screen.getByText('Go to Settings')).toBeVisible()
    })

    // Value: protects=a board name finds the repository that sits on it; fails_when=only the owner/name is searched; why_new=the question is which board holds the repository; seam=none; no_claim=more than eight matches
    test('finds a repository by the name of the board that holds it', async () => {
      // Arrange
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        {
          target: { value: 'work projects' },
        },
      )

      // Assert
      await waitFor(() => {
        expect(screen.getByText('laststance/gitbox')).toBeVisible()
      })
    })
  })

  describe('What a search says about the repositories', () => {
    /** One card on the board "Work Projects". */
    const placeRepository = (
      identifier: `${string}/${string}`,
      index: number,
    ): BoardPlacement => ({
      identifier,
      boardId: 'board-1',
      boardName: 'Work Projects',
      cardId: `00000000-0000-4000-8000-0000000000${10 + index}`,
      githubRepoId: index,
    })

    // Value: protects=a repository is found by its exact name however many others begin with it; fails_when=the list is cut in the order the cards arrive, so typing the whole name does not bring it up; why_new=the list was cut before it was ordered (#170); seam=none; no_claim=the order the server sends
    test('lists the exact name first, then names that begin with it, and says how many more there are', async () => {
      // Arrange: the exact name arrives last
      vi.mocked(getUserRepoPlacements).mockResolvedValue({
        success: true,
        data: {
          placements: [
            'laststance/my-next',
            'laststance/next-9',
            'laststance/next-8',
            'laststance/next-7',
            'laststance/next-6',
            'laststance/next-5',
            'laststance/next-4',
            'laststance/next-3',
            'laststance/next',
          ].map((name, index) =>
            placeRepository(name as `${string}/${string}`, index),
          ),
          isAllowedOnSeveralBoards: false,
        },
      })
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        { target: { value: 'next' } },
      )

      // Assert
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          'Showing 8 of 9 repositories. Type more of the name to narrow them.',
        )
      })
      expect(
        screen.getAllByText(/^laststance\//).map((name) => name.textContent),
      ).toEqual([
        'laststance/next',
        'laststance/next-3',
        'laststance/next-4',
        'laststance/next-5',
        'laststance/next-6',
        'laststance/next-7',
        'laststance/next-8',
        'laststance/next-9',
      ])
    })

    // Value: protects=who searches a repository that is on no board is told so, once that is known; fails_when=the sentence stands there while the repositories still load; why_new=one sentence stood for loading, failed and nothing found (#170); seam=none; no_claim=none beyond protects
    test('says that nothing was found only when the repositories have arrived', async () => {
      // Arrange
      let resolvePlacements: (
        result: Awaited<ReturnType<typeof getUserRepoPlacements>>,
      ) => void = () => {}
      vi.mocked(getUserRepoPlacements).mockImplementation(
        async () =>
          new Promise((resolve) => {
            resolvePlacements = resolve
          }),
      )
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.change(
        screen.getByPlaceholderText('Find a repository or command'),
        { target: { value: 'nowhere' } },
      )

      // Assert
      expect(screen.getByRole('status')).toHaveTextContent(
        'Loading repositories…',
      )
      expect(screen.queryByText('No repositories or commands found')).toBeNull()

      // Act
      await act(async () => {
        resolvePlacements({
          success: true,
          data: { placements: [], isAllowedOnSeveralBoards: false },
        })
      })

      // Assert
      expect(
        screen.getByText('No repositories or commands found'),
      ).toBeVisible()
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })
  })

  describe('Opened from the row "Search" of the sidebar', () => {
    /** The palette beside a button that opens it, as the sidebar does. */
    function renderWithSearchButton(): HTMLElement {
      render(
        <>
          <button
            type="button"
            onClick={() =>
              openCommandPalette(() =>
                screen.getByRole('button', { name: 'Search' }),
              )
            }
          >
            Search
          </button>
          <CommandPalette />
        </>,
      )
      return screen.getByRole('button', { name: 'Search' })
    }

    // Value: protects=who opened the search and changed their mind goes on where they were, by keyboard too; fails_when=closing leaves the focus on the page itself; why_new=the palette dropped the focus, and only its shortcuts command handed it back (#170); seam=animations are stand-ins; no_claim=the sidebar over the page on a phone
    test.each([
      {
        way: 'Escape',
        close: () => fireEvent.keyDown(window, { key: 'Escape' }),
      },
      { way: 'a second ⌘K', close: openPalette },
      {
        way: 'the page behind it',
        close: () =>
          fireEvent.click(screen.getByTestId('command-palette-backdrop')),
      },
      {
        way: 'its close button',
        close: () =>
          fireEvent.click(screen.getByRole('button', { name: 'Close search' })),
      },
    ])('gives the focus back to the row when $way closes it', ({ close }) => {
      // Arrange
      const searchRow = renderWithSearchButton()
      fireEvent.click(searchRow)
      const field = screen.getByPlaceholderText('Find a repository or command')
      field.focus()
      expect(searchRow).not.toHaveFocus()

      // Act
      close()

      // Assert
      expect(
        screen.queryByPlaceholderText('Find a repository or command'),
      ).toBeNull()
      expect(searchRow).toHaveFocus()
    })

    // Value: protects=⌘K on a card and Escape leave the user on that card; fails_when=only the sidebar gets the focus back; why_new=see above; seam=animations are stand-ins; no_claim=none beyond protects
    test('⌘K and Escape give the focus back to what had it', () => {
      // Arrange
      render(
        <>
          <button type="button">laststance/gitbox</button>
          <CommandPalette />
        </>,
      )
      const card = screen.getByRole('button', { name: 'laststance/gitbox' })
      card.focus()
      openPalette()
      screen.getByPlaceholderText('Find a repository or command').focus()

      // Act
      fireEvent.keyDown(window, { key: 'Escape' })

      // Assert
      expect(card).toHaveFocus()
    })

    // Value: protects=a chosen command leads on and does not pull the focus back to the sidebar; fails_when=every way of closing hands the focus back, also from the card a search has just led to; why_new=see above; seam=the router is a stand-in; no_claim=where the focus is on the new page
    test('a chosen command does not take the focus back to the row', () => {
      // Arrange
      const searchRow = renderWithSearchButton()
      fireEvent.click(searchRow)

      // Act
      fireEvent.click(screen.getByText('Go to Settings'))

      // Assert
      expect(mockPush).toHaveBeenCalledWith('/settings')
      expect(searchRow).not.toHaveFocus()
    })
  })

  describe('Shortcuts of the page', () => {
    beforeEach(() => {
      currentPath = '/board/board-1'
    })

    // Value: protects=G B, G S and N do what the palette and the help say; fails_when=nothing listens for them again; why_new=the palette showed the keys from its first version and no code read them; seam=the router is a stand-in; no_claim=that the pages open
    test.each([
      { keys: ['g', 'b'], destination: '/boards' },
      { keys: ['G', 'S'], destination: '/settings' },
      { keys: ['n'], destination: '/boards/new' },
      // G leads nowhere with N, so N keeps its own meaning
      { keys: ['g', 'n'], destination: '/boards/new' },
    ])('$keys opens $destination', ({ keys, destination }) => {
      // Arrange
      render(<CommandPalette />)

      // Act
      for (const key of keys) fireEvent.keyDown(window, { key })

      // Assert
      expect(mockPush).toHaveBeenCalledExactlyOnceWith(destination)
    })

    test('B or S alone, or after another key, opens nothing', () => {
      // Arrange
      render(<CommandPalette />)

      // Act
      for (const key of ['b', 's', 'g', 'x', 'b']) {
        fireEvent.keyDown(window, { key })
      }

      // Assert
      expect(mockPush).not.toHaveBeenCalled()
    })

    test('a letter typed in a field stays text', () => {
      // Arrange
      render(
        <>
          <CommandPalette />
          <input aria-label="Board name" />
        </>,
      )

      // Act
      fireEvent.keyDown(screen.getByLabelText('Board name'), { key: 'n' })

      // Assert
      expect(mockPush).not.toHaveBeenCalled()
    })

    test('a letter typed while a dialog is open belongs to the dialog', () => {
      // Arrange
      render(
        <>
          <CommandPalette />
          <div role="dialog" aria-label="Move to Another Board" />
        </>,
      )

      // Act
      fireEvent.keyDown(window, { key: 'n' })

      // Assert
      expect(mockPush).not.toHaveBeenCalled()
    })

    // Value: protects=closing a menu and pressing B does not lead away; fails_when=a G typed in a layer begins a shortcut; why_new=the layer was asked about at the second key only; seam=none; no_claim=none beyond protects
    test('a G typed in a dialog begins nothing, also when the dialog closes before B', () => {
      // Arrange
      const { rerender } = render(
        <>
          <CommandPalette />
          <div role="dialog" aria-label="Move to Another Board" />
        </>,
      )

      // Act
      fireEvent.keyDown(window, { key: 'g' })
      rerender(<CommandPalette />)
      fireEvent.keyDown(window, { key: 'b' })

      // Assert
      expect(mockPush).not.toHaveBeenCalled()
    })

    test('names no key on a page where it does nothing', () => {
      // Arrange
      currentPath = '/docs/mcp'
      render(<CommandPalette />)

      // Act
      openPalette()

      // Assert
      expect(screen.getByText('Go to Boards')).toBeVisible()
      expect(screen.queryByText('G B')).toBeNull()
    })

    test('⌘N is left to the browser', () => {
      // Arrange
      render(<CommandPalette />)

      // Act
      fireEvent.keyDown(window, { key: 'n', metaKey: true })

      // Assert
      expect(mockPush).not.toHaveBeenCalled()
    })

    test.each(['/', '/login', '/docs/mcp'])(
      'a letter leads nowhere on %s, which has no boards',
      (path) => {
        // Arrange
        currentPath = path
        render(<CommandPalette />)

        // Act
        fireEvent.keyDown(window, { key: 'n' })

        // Assert
        expect(mockPush).not.toHaveBeenCalled()
      },
    )

    // Value: protects=after the help closes, the keyboard goes on where it was before the palette; fails_when=the help opens while the search field of the palette has the focus, which is gone when the help closes; why_new=the help was a notice; seam=none; no_claim=the hand-back itself, which the dialog does
    test('Keyboard Shortcuts gives the focus back to what had it before the palette', () => {
      // Arrange
      render(
        <>
          <button type="button">Add Column</button>
          <CommandPalette />
        </>,
      )
      const button = screen.getByRole('button', { name: 'Add Column' })
      button.focus()
      openPalette()
      expect(button).not.toHaveFocus()

      // Act
      fireEvent.click(screen.getByText('Keyboard Shortcuts'))

      // Assert
      expect(button).toHaveFocus()
    })

    // Value: protects=Keyboard Shortcuts of the palette opens the same help as ? and the sidebar; fails_when=it answers with a list of its own, which had keys the help did not; why_new=it was a toast; seam=none; no_claim=the help itself
    test('Keyboard Shortcuts asks for the help dialog', () => {
      // Arrange
      const openHelp = vi.fn()
      window.addEventListener('gitbox:open-shortcuts-help', openHelp)
      render(<CommandPalette />)
      openPalette()

      // Act
      fireEvent.click(screen.getByText('Keyboard Shortcuts'))

      // Assert
      expect(openHelp).toHaveBeenCalledTimes(1)
      window.removeEventListener('gitbox:open-shortcuts-help', openHelp)
    })
  })
})
