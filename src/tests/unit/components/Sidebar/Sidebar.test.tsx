/**
 * Unit Test: Sidebar Component
 *
 * Test targets:
 * - Expanded/collapsed state rendering
 * - Toggle button functionality
 * - Tooltip display in collapsed mode
 * - Navigation items rendering
 * - User profile section
 * - Accessibility (ARIA labels)
 */

import { configureStore } from '@reduxjs/toolkit'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { Sidebar } from '@/components/Sidebar/Sidebar'
import { openCommandPalette } from '@/lib/events'
import settingsReducer, {
  setSidebarPageOrder,
} from '@/lib/redux/slices/settingsSlice'

import { pagesTurnedOff } from '../../pages-turned-off'

/** Path of the page the sidebar stands beside. A test sets another one. */
const currentPage = vi.hoisted(() => ({ pathname: '/boards' }))

vi.mock('next/navigation', () => ({
  usePathname: () => currentPage.pathname,
}))

// Mock server actions
vi.mock('@/lib/actions/auth', () => ({
  signOut: vi.fn(),
}))

// Mock lib/events
vi.mock('@/lib/events', () => ({
  openCommandPalette: vi.fn(),
  openShortcutsHelp: vi.fn(),
}))

/**
 * Creates a test store with initial sidebar collapsed state
 * @param isCollapsed - Initial collapsed state
 */
function createTestStore(isCollapsed = false) {
  return configureStore({
    reducer: {
      settings: settingsReducer,
    },
    preloadedState: {
      settings: {
        theme: 'system' as const,
        typography: { baseSize: 16, scale: 1.25 },
        compactMode: false,
        organizationFilter: 'all',
        sidebarCollapsed: isCollapsed,
        noteEditorHeight: 400,
      },
    },
  })
}

/**
 * Renders Sidebar with Redux provider
 */
function renderSidebar(
  props?: Partial<Parameters<typeof Sidebar>[0]>,
  isCollapsed = false,
) {
  const store = createTestStore(isCollapsed)
  return {
    ...render(
      <Provider store={store}>
        <Sidebar userName="octocat" {...props} />
      </Provider>,
    ),
    store,
  }
}

describe('Sidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentPage.pathname = '/boards'
  })

  describe('Expanded State', () => {
    test('should render with w-64 width class when expanded', () => {
      renderSidebar()

      const sidebar = screen.getByRole('complementary')
      expect(sidebar).toHaveClass('w-64')
    })

    test('should display GitBox logo text when expanded', () => {
      renderSidebar()

      expect(screen.getByText('GitBox')).toBeInTheDocument()
    })

    test('should display full navigation labels when expanded', () => {
      renderSidebar()

      expect(screen.getByText('Boards')).toBeInTheDocument()
      expect(screen.getByText('Favorites')).toBeInTheDocument()
      expect(screen.getByText('Settings')).toBeInTheDocument()
      expect(screen.getByText('Shortcuts')).toBeInTheDocument()
    })

    test('should display user name when expanded', () => {
      renderSidebar({ userName: 'testuser' })

      expect(screen.getByText('testuser')).toBeInTheDocument()
    })

    test('should display "Sign Out" button text when expanded', () => {
      renderSidebar()

      expect(screen.getByText('Sign Out')).toBeInTheDocument()
    })
  })

  describe('Collapsed State', () => {
    test('should render with w-16 width class when collapsed', () => {
      renderSidebar({}, true)

      const sidebar = screen.getByRole('complementary')
      expect(sidebar).toHaveClass('w-16')
    })

    test('should NOT display GitBox logo text when collapsed', () => {
      renderSidebar({}, true)

      expect(screen.queryByText('GitBox')).not.toBeInTheDocument()
    })

    test('should NOT display navigation labels when collapsed', () => {
      renderSidebar({}, true)

      // These should be in tooltips only, not visible text
      expect(screen.queryByText('Boards')).not.toBeInTheDocument()
      expect(screen.queryByText('Favorites')).not.toBeInTheDocument()
    })

    test('should NOT display user name text when collapsed', () => {
      renderSidebar({ userName: 'testuser' }, true)

      // User name should only be in tooltip
      expect(screen.queryByText('testuser')).not.toBeInTheDocument()
    })

    test('should NOT display "Sign Out" text when collapsed', () => {
      renderSidebar({}, true)

      expect(screen.queryByText('Sign Out')).not.toBeInTheDocument()
    })
  })

  describe('Toggle Button', () => {
    test('should display toggle button', () => {
      renderSidebar()

      const toggleButton = screen.getByRole('button', {
        name: /collapse sidebar/i,
      })
      expect(toggleButton).toBeInTheDocument()
    })

    test('should have "Expand sidebar" label when collapsed', () => {
      renderSidebar({}, true)

      const toggleButton = screen.getByRole('button', {
        name: /expand sidebar/i,
      })
      expect(toggleButton).toBeInTheDocument()
    })

    // Value: protects=the toggle answers the pointer with the fill of a row, computed per theme in sidebar-label-contrast.test.ts; fails_when=it keeps the accent fill of a ghost button, which is the sidebar's own color in the system light theme; why_new=no test names the fill; seam=none; no_claim=what a browser paints
    test('has the fill of a row under the pointer', () => {
      renderSidebar()

      const toggleButton = screen.getByRole('button', {
        name: 'Collapse sidebar',
      })
      expect(toggleButton).toHaveClass('hover:bg-sidebar-foreground/5')
      expect(toggleButton).not.toHaveClass('hover:bg-accent')
    })

    test('should dispatch toggle action when clicked', () => {
      const { store } = renderSidebar()

      const toggleButton = screen.getByRole('button', {
        name: /collapse sidebar/i,
      })
      fireEvent.click(toggleButton)

      expect(store.getState().settings.sidebarCollapsed).toBe(true)
    })

    test('should toggle from collapsed to expanded', () => {
      const { store } = renderSidebar({}, true)

      const toggleButton = screen.getByRole('button', {
        name: /expand sidebar/i,
      })
      fireEvent.click(toggleButton)

      expect(store.getState().settings.sidebarCollapsed).toBe(false)
    })

    test('keeps the keyboard focus on the toggle when the sidebar is collapsed and when it is expanded again', async () => {
      // Arrange: a keyboard user stands on the toggle
      const user = userEvent.setup()
      renderSidebar()
      const toggle = screen.getByRole('button', { name: 'Collapse sidebar' })
      toggle.focus()

      // Act
      await user.keyboard('{Enter}')

      // Assert: the rail shows the same button, not a second one that would
      // have taken its place and left the focus on nothing
      const railToggle = screen.getByRole('button', { name: 'Expand sidebar' })
      expect(railToggle).toBe(toggle)
      expect(railToggle).toHaveFocus()

      // Act
      await user.keyboard('{Enter}')

      // Assert
      expect(
        screen.getByRole('button', { name: 'Collapse sidebar' }),
      ).toHaveFocus()
    })
  })

  describe('Navigation Links', () => {
    test.each([false, true])(
      'Repository Inbox and Focus Board are the first links of the sidebar (as the icon rail: %s)',
      (isCollapsed) => {
        // Arrange
        renderSidebar({}, isCollapsed)

        // Act
        const [firstLink, secondLink] = within(
          screen.getByRole('navigation'),
        ).getAllByRole('link')

        // Assert
        expect(firstLink).toHaveAccessibleName('Repository Inbox')
        expect(firstLink).toHaveAttribute('href', '/inbox')
        expect(secondLink).toHaveAccessibleName('Focus Board')
        expect(secondLink).toHaveAttribute('href', '/focus')
      },
    )

    test('should render Boards link', () => {
      renderSidebar()

      const link = screen.getByRole('link', { name: 'Boards' })
      expect(link).toHaveAttribute('href', '/boards')
    })

    // Value: protects=the logo leads to the boards, with a name also where the rail shows the mark alone; fails_when=the logo is a picture again or has no name in the rail; why_new=the logo was no link; seam=none; no_claim=that the press opens the page (sidebar-rows.spec.ts)
    test.each([false, true])(
      'the logo is a link to the boards (as the icon rail: %s)',
      (isCollapsed) => {
        // Arrange & Act
        renderSidebar({}, isCollapsed)

        // Assert
        expect(screen.getByRole('link', { name: 'GitBox' })).toHaveAttribute(
          'href',
          '/boards',
        )
      },
    )

    test('should render Favorites link', () => {
      renderSidebar()

      const link = screen.getByRole('link', { name: /favorites/i })
      expect(link).toHaveAttribute('href', '/boards/favorites')
    })

    test('should render Settings link', () => {
      renderSidebar()

      const link = screen.getByRole('link', { name: /settings/i })
      expect(link).toHaveAttribute('href', '/settings')
    })

    test('opens the MCP Server guide in a new tab, so the board stays open beside it', () => {
      // Arrange
      renderSidebar()

      // Assert
      const guideLink = screen.getByRole('link', {
        name: 'MCP Server (opens in a new tab)',
      })
      expect(guideLink).toBeVisible()
      expect(guideLink).toHaveAttribute('href', '/docs/mcp')
      expect(guideLink).toHaveAttribute('target', '_blank')
    })

    test('says in the icon rail too what the MCP Server link opens', () => {
      // Arrange
      renderSidebar({}, true)

      // Assert
      expect(
        screen.getByRole('link', { name: 'MCP Server (opens in a new tab)' }),
      ).toHaveAttribute('href', '/docs/mcp')
      expect(screen.queryByText('MCP Server')).not.toBeInTheDocument()
    })

    // Value: protects=the row of the page the user is on stands out by a fill and by the text color, both computed per theme in sidebar-label-contrast.test.ts; fails_when=the label is drawn in the theme color or on another fill, which that test does not compute; why_new=no other test names the classes; seam=none; no_claim=the contrast itself
    test('marks the page the user is on with a tint of the text color under a label in the text color', () => {
      // Arrange & Act
      renderSidebar()

      // Assert
      expect(screen.getByRole('link', { name: 'Boards' })).toHaveClass(
        'bg-sidebar-foreground/10',
        'text-sidebar-foreground',
      )
      expect(screen.getByRole('link', { name: 'Favorites' })).toHaveClass(
        'text-muted-foreground',
        'hover:bg-sidebar-foreground/5',
        'hover:text-sidebar-foreground',
      )
    })

    // Value: protects=who is on a page sees and hears which row it belongs to, in the open sidebar and in the icon rail; fails_when=a board or the account page marks no row again, or a second row is marked; why_new=only the list of boards was checked; seam=usePathname is mocked; no_claim=how a screen reader announces it
    test.each([
      { pathname: '/boards', row: 'Boards', ariaCurrent: 'page' },
      { pathname: '/board/8f0e2c1a', row: 'Boards', ariaCurrent: 'true' },
      { pathname: '/boards/new', row: 'Boards', ariaCurrent: 'true' },
      {
        pathname: '/boards/favorites',
        row: 'Favorites',
        ariaCurrent: 'page',
      },
      { pathname: '/inbox', row: 'Repository Inbox', ariaCurrent: 'page' },
      { pathname: '/focus', row: 'Focus Board', ariaCurrent: 'page' },
      { pathname: '/cockpit', row: 'Project Cockpit', ariaCurrent: 'page' },
      { pathname: '/vigil', row: 'Vigil', ariaCurrent: 'page' },
      { pathname: '/settings', row: 'Settings', ariaCurrent: 'page' },
      { pathname: '/account', row: 'octocat', ariaCurrent: 'page' },
    ])(
      '$pathname marks the row "$row" and no other, open and as the icon rail',
      ({ pathname, row, ariaCurrent }) => {
        for (const isCollapsed of [false, true]) {
          // Arrange
          currentPage.pathname = pathname

          // Act
          const { unmount } = renderSidebar({}, isCollapsed)

          // Assert
          const markedRows = screen
            .getAllByRole('link')
            .filter((link) => link.hasAttribute('aria-current'))
          expect(markedRows).toEqual([screen.getByRole('link', { name: row })])
          expect(markedRows[0]).toHaveAttribute('aria-current', ariaCurrent)
          expect(markedRows[0]).toHaveClass('bg-sidebar-foreground/10')
          unmount()
        }
      },
    )
  })

  describe('Order of the page links', () => {
    // Value: protects=the order the user made is the one on the page, and a page that came later has a link; fails_when=the stored order is not read, or a page is lost; why_new=the order was fixed; seam=the store is filled by hand; no_claim=dragging, see sidebar-page-order.spec.ts
    test('is the stored one, with a new page behind the page it follows by default', () => {
      // Arrange: stored before Vigil
      const store = createTestStore()
      store.dispatch(
        setSidebarPageOrder([
          'boards',
          'cockpit',
          'inbox',
          'focus',
          'favorites',
        ]),
      )

      // Act
      render(
        <Provider store={store}>
          <Sidebar userName="octocat" />
        </Provider>,
      )

      // Assert
      expect(
        within(screen.getByRole('navigation'))
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual([
        'Boards',
        'Project Cockpit',
        'Vigil',
        'Repository Inbox',
        'Focus Board',
        'Favorites',
        'Settings',
        'MCP Server',
      ])
    })
  })

  describe('Pages that are turned off', () => {
    // Value: protects=a page the user turned off has no row, in their own order of the others, open and as the rail; fails_when=the row is left, or the order is lost with it; why_new=pages can be turned off; seam=the store and the provider are filled by hand; no_claim=the drag around it, see page-switches.spec.ts
    test.each([false, true])(
      'have no row, and the others keep their order (as the icon rail: %s)',
      (isCollapsed) => {
        // Arrange
        const store = createTestStore(isCollapsed)
        store.dispatch(
          setSidebarPageOrder([
            'boards',
            'focus',
            'vigil',
            'inbox',
            'favorites',
            'cockpit',
          ]),
        )

        // Act
        render(
          <Provider store={store}>
            <Sidebar userName="octocat" />
          </Provider>,
          { wrapper: pagesTurnedOff('focus', 'favorites') },
        )

        // Assert
        expect(
          within(screen.getByRole('navigation'))
            .getAllByRole('link')
            .map((link) => link.getAttribute('href')),
        ).toEqual([
          '/boards',
          '/vigil',
          '/inbox',
          '/cockpit',
          '/settings',
          '/docs/mcp',
        ])
      },
    )
  })

  describe('Navigation Dividers', () => {
    test.each([false, true])(
      'one divider stands between Favorites and Settings (as the icon rail: %s)',
      (isCollapsed) => {
        // Arrange
        renderSidebar({}, isCollapsed)

        // Act
        const navigation = screen.getByRole('navigation')
        const dividers = Array.from(navigation.children).filter((child) =>
          child.classList.contains('border-t'),
        )

        // Assert
        expect(dividers).toHaveLength(1)
        expect(
          dividers[0]?.previousElementSibling?.lastElementChild,
        ).toHaveAttribute('href', '/boards/favorites')
        expect(
          dividers[0]?.nextElementSibling?.firstElementChild,
        ).toHaveAttribute('href', '/settings')
      },
    )
  })

  describe('Search row', () => {
    // Value: protects=a visible way to the search that finds a repository on any board; fails_when=the row is gone, stands below the pages, or opens something else; why_new=only ⌘K opened the palette, and nothing on the page said so (#170); seam=the event is a stand-in; no_claim=the search itself
    test('is the first row, opens the command palette and is what gets the focus back', () => {
      // Arrange
      renderSidebar()
      const firstRow = screen.getByRole('navigation').querySelector('a, button')

      // Act
      const search = screen.getByRole('button', { name: 'Search' })
      fireEvent.click(search)

      // Assert
      expect(firstRow).toBe(search)
      expect(openCommandPalette).toHaveBeenCalledTimes(1)
      const findOpener = vi.mocked(openCommandPalette).mock.calls[0]![0]
      expect(findOpener()).toBe(search)
    })

    // Value: protects=the keys that open the search are shown and announced, and are no part of its name; fails_when=the row is read out as "Search ⌘K" or names no keys; why_new=new row; seam=none; no_claim=that the keys work
    test('shows ⌘K and tells assistive technology both key combinations', () => {
      // Act
      renderSidebar()

      // Assert
      const search = screen.getByRole('button', { name: 'Search' })
      expect(within(search).getByText('⌘K')).toBeVisible()
      expect(search).toHaveAttribute('aria-keyshortcuts', 'Meta+K Control+K')
    })
  })

  describe('Shortcuts Button', () => {
    test('should render Shortcuts button', () => {
      renderSidebar()

      const button = screen.getByRole('button', { name: /shortcuts/i })
      expect(button).toBeInTheDocument()
    })

    test('should call openShortcutsHelp when clicked', async () => {
      const { openShortcutsHelp } = await import('@/lib/events')
      renderSidebar()

      const button = screen.getByRole('button', { name: /shortcuts/i })
      fireEvent.click(button)

      expect(openShortcutsHelp).toHaveBeenCalled()
    })
  })

  describe('User Profile Section', () => {
    test('should render user avatar when provided', () => {
      renderSidebar({
        userName: 'octocat',
        userAvatar: 'https://avatars.githubusercontent.com/u/1?v=4',
      })

      // The name is said once, by the text beside the picture
      const account = screen.getByRole('link', { name: 'octocat' })
      expect(within(account).getByRole('presentation')).toHaveAttribute(
        'src',
        expect.stringContaining('avatars.githubusercontent.com'),
      )
    })

    test('should render fallback icon when no avatar provided', () => {
      renderSidebar({ userName: 'testuser' })

      // Fallback div with User icon should be present
      const profileLink = screen.getByRole('link', { name: /testuser/i })
      expect(profileLink).toBeInTheDocument()
    })

    test('should render account link', () => {
      renderSidebar()

      const accountLink = screen.getByRole('link', { name: /octocat/i })
      expect(accountLink).toHaveAttribute('href', '/account')
    })

    test('should render sign out button', () => {
      renderSidebar()

      // In expanded mode, there's a button with "Sign Out" text
      const signOutButton = screen.getByRole('button', { name: /sign out/i })
      expect(signOutButton).toBeInTheDocument()
    })

    test('should call signOut when sign out button is clicked', async () => {
      const { signOut } = await import('@/lib/actions/auth')
      renderSidebar()

      const signOutButton = screen.getByRole('button', { name: /sign out/i })
      fireEvent.click(signOutButton)

      // Sign-out waits for the unsaved note to be written, then calls the action
      await waitFor(() => {
        expect(signOut).toHaveBeenCalled()
      })
    })
  })

  describe('ThemeToggle Integration', () => {
    test('should render ThemeToggle component', () => {
      renderSidebar()

      // Theme toggle shows "Theme" text when expanded
      expect(screen.getByText('Theme')).toBeInTheDocument()
    })

    // Value: protects=the name of the current theme beside "Theme" is readable on the sidebar, at rest and under the pointer; fails_when=the name is dimmed again (at 70% it was between 2.6:1 and 4.0:1 in every theme), or gets a color of its own, which would not follow the button under the pointer; why_new=no test named the color of that label; seam=none; no_claim=the contrast itself (computed for every theme in sidebar-label-contrast.test.ts)
    test('shows the name of the current theme in the color of its button, muted at rest, and not dimmed further', () => {
      // Arrange & Act: the store starts with the system theme
      renderSidebar()

      // Assert: the button is muted and takes the text color of the sidebar
      // under the pointer; the name follows it, with no color and no opacity of its own
      const currentThemeName = screen.getByText('System')
      const themeButton = screen.getByRole('button', { name: /Theme/ })
      expect(themeButton).toContainElement(currentThemeName)
      expect(themeButton).toHaveClass(
        'text-muted-foreground',
        'hover:text-sidebar-foreground',
      )
      expect(currentThemeName).toHaveAttribute(
        'class',
        'ml-auto truncate font-normal',
      )
    })
  })

  describe('Accessibility', () => {
    test('should have complementary role for aside element', () => {
      renderSidebar()

      const sidebar = screen.getByRole('complementary')
      expect(sidebar).toBeInTheDocument()
    })

    test('should have navigation element', () => {
      renderSidebar()

      const nav = screen.getByRole('navigation')
      expect(nav).toBeInTheDocument()
    })

    test('should have proper aria-label on toggle button', () => {
      renderSidebar()

      const toggleButton = screen.getByRole('button', {
        name: /collapse sidebar/i,
      })
      expect(toggleButton).toHaveAttribute('aria-label', 'Collapse sidebar')
    })

    test('should have proper aria-label on sign out button', () => {
      renderSidebar({}, true)

      const signOutButton = screen.getByRole('button', { name: /sign out/i })
      expect(signOutButton).toHaveAttribute('aria-label', 'Sign Out')
    })
  })

  describe('CSS Transition', () => {
    test('should have transition classes for width animation', () => {
      renderSidebar()

      const sidebar = screen.getByRole('complementary')
      expect(sidebar).toHaveClass('transition-[width]')
      expect(sidebar).toHaveClass('md:transition-none')
      expect(sidebar).toHaveClass('duration-300')
      expect(sidebar).toHaveClass('ease-out')
    })
  })
})
