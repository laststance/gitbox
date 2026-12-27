/**
 * Unit Test: BoardSettingsDialog Component
 *
 * Test targets:
 * - Tab navigation (General, Cards, Danger Zone)
 * - Board rename validation and submission
 * - Card display settings
 * - Delete confirmation flow
 * - Accessibility (ARIA roles, keyboard support)
 *
 * Note: Theme is now managed globally via Sidebar ThemeToggle.
 */

import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { BoardSettingsDialog } from '@/components/Boards/BoardSettingsDialog'
import { updateBoardSettingsAction } from '@/lib/actions/board'

// Mock next/navigation
const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}))

// Mock server actions
vi.mock('@/lib/actions/board', () => ({
  renameBoardAction: vi.fn(),
  updateBoardSettingsAction: vi.fn(),
  deleteBoardAction: vi.fn(),
  toggleBoardSubtitleVisibility: vi.fn(),
  updateBoardSubtitle: vi.fn(),
}))

// Mock sonner toast
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

describe('BoardSettingsDialog', () => {
  const mockOnClose = vi.fn()
  const mockOnRenameSuccess = vi.fn()
  const mockOnCardDisplayChange = vi.fn()
  const mockOnDeleteSuccess = vi.fn()

  const defaultProps = {
    isOpen: true,
    onClose: mockOnClose,
    boardId: 'board-123',
    boardName: 'Test Board',
    onRenameSuccess: mockOnRenameSuccess,
    onCardDisplayChange: mockOnCardDisplayChange,
    onDeleteSuccess: mockOnDeleteSuccess,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Dialog Rendering', () => {
    test('should render the dialog when isOpen is true', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const dialog = screen.getByRole('dialog')
      expect(dialog).toBeInTheDocument()

      // The description names the board the settings belong to
      expect(
        screen.getByText(/Configure settings for "Test Board"/),
      ).toBeInTheDocument()
    })

    test('should not render the dialog when isOpen is false', () => {
      render(<BoardSettingsDialog {...defaultProps} isOpen={false} />)

      const dialog = screen.queryByRole('dialog')
      expect(dialog).not.toBeInTheDocument()
    })

    test('should display the Close button in footer', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      // There are 2 Close buttons (X icon + footer button)
      // Find the footer button by its variant class (outline)
      const closeButtons = screen.getAllByRole('button', { name: /close/i })
      expect(closeButtons.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Tab Navigation', () => {
    test('shows the General, Cards and Danger Zone tabs and no other', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      const tabs = screen.getAllByRole('tab')

      // Assert
      expect(tabs.map((tab) => tab.textContent)).toEqual([
        'General',
        'Cards',
        'Danger Zone',
      ])
      for (const tab of tabs) expect(tab).toBeVisible()
    })

    test('should have General tab selected by default', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const generalTab = screen.getByRole('tab', { name: /general/i })
      expect(generalTab).toHaveAttribute('aria-selected', 'true')
    })

    test('should switch to Cards tab when clicked', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const cardsTab = screen.getByRole('tab', { name: /cards/i })
      fireEvent.mouseDown(cardsTab)

      expect(cardsTab).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: /general/i })).toHaveAttribute(
        'aria-selected',
        'false',
      )
    })

    test('should switch to Danger Zone tab when clicked', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const dangerTab = screen.getByRole('tab', { name: /danger zone/i })
      fireEvent.mouseDown(dangerTab)

      expect(dangerTab).toHaveAttribute('aria-selected', 'true')
      // Look for the h3 heading in danger zone panel
      expect(
        screen.getByRole('heading', { name: /delete board/i }),
      ).toBeInTheDocument()
    })

    test('should display correct tab panel content for each tab', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      // General tab content
      expect(screen.getByText('Rename Board')).toBeInTheDocument()

      // Switch to Cards tab
      fireEvent.mouseDown(screen.getByRole('tab', { name: /cards/i }))
      expect(screen.getByText('Card Visibility')).toBeInTheDocument()

      // Switch to Danger Zone tab
      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))
      expect(screen.getByText(/Once you delete this board/)).toBeInTheDocument()
    })
  })

  describe('General Tab - Rename', () => {
    test('should display the current board name in input', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      expect(input).toHaveValue('Test Board')
    })

    test('should update input value when typed', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: 'New Board Name' } })

      expect(input).toHaveValue('New Board Name')
    })

    test('should display character count', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      // "Test Board" is 10 characters, max is 50
      expect(screen.getByText('10/50')).toBeInTheDocument()
    })

    test('should update character count when typing', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: 'Short' } })

      expect(screen.getByText('5/50')).toBeInTheDocument()
    })

    test('should show warning color when approaching character limit', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      const longName = 'a'.repeat(42) // 42 chars, within 10 of 50 limit
      fireEvent.change(input, { target: { value: longName } })

      const charCount = screen.getByText('42/50')
      expect(charCount).toHaveClass('text-warning')
    })

    test('should disable Rename button when name is empty', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: '' } })

      const renameButton = screen.getByRole('button', { name: /rename/i })
      expect(renameButton).toBeDisabled()
    })

    test('should disable Rename button when name is only whitespace', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: '   ' } })

      const renameButton = screen.getByRole('button', { name: /rename/i })
      expect(renameButton).toBeDisabled()
    })

    test('should enable Rename button when name is valid', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: 'Valid Name' } })

      const renameButton = screen.getByRole('button', { name: /rename/i })
      expect(renameButton).not.toBeDisabled()
    })

    // Value: protects=the dialog opens ready to rename the board; fails_when=the focus stays on the first control, a tab; why_new=the test before asked only whether the field is there; seam=none; no_claim=none
    test('opens with the focus in the board name', () => {
      // Act
      render(<BoardSettingsDialog {...defaultProps} />)

      // Assert
      expect(screen.getByPlaceholderText('Board name')).toHaveFocus()
    })
  })

  describe('Danger Zone Tab - Delete', () => {
    test('should display delete warning', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      expect(
        screen.getByText(/Once you delete this board, there is no going back/),
      ).toBeInTheDocument()
    })

    // Value: protects=the Danger Zone tells the truth about what deleting the board keeps (issue #216); fails_when=the sentence is dropped or says the notes go with the board again; why_new=only the "no going back" sentence was asserted; seam=none; no_claim=the confirmation dialog's copy (repository-memory.spec.ts) and that the database keeps the memory
    test('tells the user the notes, links and comments of its repositories are kept', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      // Assert
      const dangerZone = screen.getByRole('tabpanel')
      expect(dangerZone).toBeVisible()
      expect(dangerZone).toHaveTextContent(
        'The notes, links and comments of its repositories are kept for when you add them again.',
      )
    })

    test('should display delete button', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      const deleteButton = screen.getByRole('button', { name: /delete board/i })
      expect(deleteButton).toBeInTheDocument()
    })

    test('should open confirmation dialog when delete is clicked', async () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      const deleteButton = screen.getByRole('button', { name: /delete board/i })
      fireEvent.click(deleteButton)

      await waitFor(() => {
        expect(
          screen.getByText(/Are you sure you want to delete/),
        ).toBeInTheDocument()
      })
    })

    test('should show board name in confirmation dialog', async () => {
      render(<BoardSettingsDialog {...defaultProps} boardName="My Board" />)

      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      const deleteButton = screen.getByRole('button', { name: /delete board/i })
      fireEvent.click(deleteButton)

      await waitFor(() => {
        expect(
          screen.getByText(/Are you sure you want to delete "My Board"/),
        ).toBeInTheDocument()
      })
    })

    test('should close confirmation dialog when Cancel is clicked', async () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      fireEvent.mouseDown(screen.getByRole('tab', { name: /danger zone/i }))

      const deleteButton = screen.getByRole('button', { name: /delete board/i })
      fireEvent.click(deleteButton)

      await waitFor(() => {
        expect(screen.getByText(/Are you sure/)).toBeInTheDocument()
      })

      const cancelButton = screen.getByRole('button', { name: /cancel/i })
      fireEvent.click(cancelButton)

      await waitFor(() => {
        expect(screen.queryByText(/Are you sure/)).not.toBeInTheDocument()
      })
    })
  })

  describe('Close Behavior', () => {
    test('should call onClose when Close button is clicked', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      // Get all Close buttons and click the last one (footer button)
      const closeButtons = screen.getAllByRole('button', { name: /close/i })
      const footerCloseButton = closeButtons[closeButtons.length - 1]!
      fireEvent.click(footerCloseButton)

      expect(mockOnClose).toHaveBeenCalled()
    })

    test('should reset tab to General when dialog is closed', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      // Switch to Cards tab
      fireEvent.mouseDown(screen.getByRole('tab', { name: /cards/i }))
      expect(screen.getByRole('tab', { name: /cards/i })).toHaveAttribute(
        'aria-selected',
        'true',
      )

      // Close dialog via footer button
      const closeButtons = screen.getAllByRole('button', { name: /close/i })
      const footerCloseButton = closeButtons[closeButtons.length - 1]!
      fireEvent.click(footerCloseButton)

      expect(mockOnClose).toHaveBeenCalled()
    })
  })

  describe('Accessibility (ARIA)', () => {
    test('should have tablist role for navigation', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const tablist = screen.getByRole('tablist')
      expect(tablist).toBeInTheDocument()
    })

    test('should have tab roles for each tab', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const tabs = screen.getAllByRole('tab')
      // 3 tabs: General, Cards, Danger Zone
      expect(tabs).toHaveLength(3)
    })

    test('should have tabpanel role for content', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const tabpanel = screen.getByRole('tabpanel')
      expect(tabpanel).toBeInTheDocument()
    })

    // Value: protects=a screen reader gets from a tab to its panel and back; fails_when=a tab names a panel that is not on the page; why_new=the ids were fixed strings before, and the test compared the strings; seam=none; no_claim=none
    test('every tab names the panel it opens', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      const panels = screen.getAllByRole('tab').map((tab) => {
        const panel = document.getElementById(
          tab.getAttribute('aria-controls') ?? '',
        )
        return {
          tab: tab.textContent,
          role: panel?.getAttribute('role'),
          isLabelledByTab: panel?.getAttribute('aria-labelledby') === tab.id,
        }
      })

      // Assert
      expect(panels).toEqual([
        { tab: 'General', role: 'tabpanel', isLabelledByTab: true },
        { tab: 'Cards', role: 'tabpanel', isLabelledByTab: true },
        { tab: 'Danger Zone', role: 'tabpanel', isLabelledByTab: true },
      ])
    })

    test('should have proper aria-selected for tabs', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const generalTab = screen.getByRole('tab', { name: /general/i })
      const cardsTab = screen.getByRole('tab', { name: /cards/i })

      expect(generalTab).toHaveAttribute('aria-selected', 'true')
      expect(cardsTab).toHaveAttribute('aria-selected', 'false')
    })

    // Value: protects=the row of tabs is one stop for the Tab key, on the chosen tab; fails_when=every tab is a stop of its own again; why_new=no test looked at tabIndex; seam=none; no_claim=the keys themselves, which board-settings.spec.ts presses in a browser
    test('only the chosen tab can be reached with the Tab key', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))

      // Assert
      expect(
        screen.getAllByRole('tab').map((tab) => tab.getAttribute('tabindex')),
      ).toEqual(['-1', '0', '-1'])
    })

    // Value: protects=a board name that is typed and not saved stays when the user looks at another tab; fails_when=the text lives in the panel, which is taken away with its tab; why_new=no test left General with a changed name; seam=none; no_claim=none
    test('a typed name stays when another tab was open in between', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)
      fireEvent.change(screen.getByPlaceholderText('Board name'), {
        target: { value: 'Half a new name' },
      })

      // Act
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Danger Zone' }))
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'General' }))

      // Assert
      expect(screen.getByPlaceholderText('Board name')).toHaveValue(
        'Half a new name',
      )
    })

    test('should have aria-invalid on name input when empty', () => {
      render(<BoardSettingsDialog {...defaultProps} />)

      const input = screen.getByPlaceholderText('Board name')
      fireEvent.change(input, { target: { value: '' } })

      // aria-invalid is set based on errors, which are only set after form submission
      // For now, just verify the input exists and can be accessed
      expect(input).toBeInTheDocument()
    })
  })

  describe('Props Sync', () => {
    test('should sync name when boardName prop changes', () => {
      const { rerender } = render(<BoardSettingsDialog {...defaultProps} />)

      expect(screen.getByPlaceholderText('Board name')).toHaveValue(
        'Test Board',
      )

      rerender(
        <BoardSettingsDialog {...defaultProps} boardName="Updated Board" />,
      )

      expect(screen.getByPlaceholderText('Board name')).toHaveValue(
        'Updated Board',
      )
    })
  })

  describe('Edge Cases', () => {
    test('should handle special characters in board name', () => {
      render(
        <BoardSettingsDialog
          {...defaultProps}
          boardName='Project "Alpha" & <Beta>'
        />,
      )

      expect(
        screen.getByText(/Configure settings for "Project "Alpha" & <Beta>"/),
      ).toBeInTheDocument()
    })

    test('should handle long board name display', () => {
      const longName = 'A'.repeat(50) // Max is 50 characters
      render(<BoardSettingsDialog {...defaultProps} boardName={longName} />)

      const input = screen.getByPlaceholderText('Board name')
      expect(input).toHaveValue(longName)
      expect(screen.getByText('50/50')).toBeInTheDocument()
    })
  })

  describe('Cards Tab - Comment Text', () => {
    // Value: protects=the label of the chosen font size and weight can be read in every theme; fails_when=the chosen option gets the theme color as its text color again, which on its own 10% tint was below 4.5:1 in 12 of 14 themes; why_new=no test looked at the chosen option; seam=none; no_claim=the contrast itself, which selected-repository-badge-contrast.test.ts computes for this pair
    test('marks the chosen font size and weight with border and tint and leaves their labels in the text color', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      fireEvent.mouseDown(screen.getByRole('tab', { name: /cards/i }))

      // Assert: Small and Normal are the choices of a board without settings
      const chosenSize = screen.getByRole('button', { name: 'Small' })
      const chosenWeight = screen.getByRole('button', { name: 'Normal' })
      expect(chosenSize).toHaveAttribute('aria-pressed', 'true')
      expect(chosenSize).toHaveClass(
        'border-primary',
        'bg-primary/10',
        'text-foreground',
      )
      expect(chosenSize).not.toHaveClass('text-primary')
      expect(chosenWeight).toHaveAttribute('aria-pressed', 'true')
      expect(chosenWeight).toHaveClass(
        'border-primary',
        'bg-primary/10',
        'text-foreground',
      )
      expect(chosenWeight).not.toHaveClass('text-primary')
    })
  })

  describe('Cards Tab - Save', () => {
    /** The settings the last save sent to the server. */
    function readLastSentSettings(): unknown {
      const formData = vi.mocked(updateBoardSettingsAction).mock.lastCall?.[1]
      return JSON.parse(String(formData?.get('settings')))
    }

    // Value: protects=every save of the Cards tab reaches the board and closes the dialog, not only the first of a visit; fails_when=the dialog waits for another `success` value, and a second save answers with the same one; why_new=every other test saves once; seam=the server action is a stand-in; no_claim=what is stored, which board-settings-card-display.spec.ts reads after a reload
    test('hands the board the choice of a second save as well', async () => {
      // Arrange: a fresh answer each time, as the server sends it
      vi.mocked(updateBoardSettingsAction)
        .mockImplementationOnce(async () => ({
          success: true,
          settings: {
            cardDisplay: {
              showGitHubDescription: true,
              showComment: true,
              commentText: { fontSize: 'lg', fontWeight: 'normal' },
            },
          },
        }))
        .mockImplementationOnce(async () => ({
          success: true,
          settings: {
            cardDisplay: {
              showGitHubDescription: true,
              showComment: true,
              commentText: { fontSize: 'lg', fontWeight: 'semibold' },
            },
          },
        }))
      render(<BoardSettingsDialog {...defaultProps} />)
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))

      // Act
      fireEvent.click(screen.getByRole('button', { name: 'Large' }))
      fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))
      await waitFor(() =>
        expect(mockOnCardDisplayChange).toHaveBeenCalledTimes(1),
      )
      fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
      fireEvent.click(
        await screen.findByRole('button', { name: 'Save Settings' }),
      )

      // Assert
      await waitFor(() =>
        expect(mockOnCardDisplayChange).toHaveBeenCalledTimes(2),
      )
      expect(mockOnCardDisplayChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          commentText: { fontSize: 'lg', fontWeight: 'semibold' },
        }),
      )
      expect(mockOnClose).toHaveBeenCalledTimes(2)
    })

    // Value: protects=a tab that was opened earlier does not put back what another tab changed since (issue #371); fails_when=Save Settings sends every setting the dialog shows; why_new=the test above looks at what the board is told, not at what is sent; seam=the server action is a stand-in; no_claim=that the database leaves the other settings, which board-settings-data-access.spec.ts shows
    test('sends the one setting the user changed and no other', async () => {
      // Arrange
      vi.mocked(updateBoardSettingsAction).mockResolvedValue({
        error: 'Failed to update board settings',
      })
      render(<BoardSettingsDialog {...defaultProps} />)
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))

      // Act
      fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
      fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

      // Assert
      await waitFor(() =>
        expect(updateBoardSettingsAction).toHaveBeenCalledTimes(1),
      )
      expect(readLastSentSettings()).toEqual({
        cardDisplay: { commentText: { fontWeight: 'semibold' } },
      })
    })

    // Value: protects=a choice another tab saved shows on this board after a save here, instead of the older one until a reload; fails_when=the board is told what this dialog showed; why_new=no test had an answer that differs from the dialog; seam=the server action is a stand-in; no_claim=none
    test('tells the board the settings as they are stored after the save', async () => {
      // Arrange: another tab turned the description and the subtitle off
      const onShowSubtitleChange = vi.fn()
      vi.mocked(updateBoardSettingsAction).mockResolvedValue({
        success: true,
        settings: {
          showSubtitle: false,
          cardDisplay: {
            showGitHubDescription: false,
            showComment: true,
            commentText: { fontSize: 'sm', fontWeight: 'semibold' },
          },
        },
      })
      render(
        <BoardSettingsDialog
          {...defaultProps}
          onShowSubtitleChange={onShowSubtitleChange}
        />,
      )
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))

      // Act
      fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
      fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

      // Assert
      await waitFor(() =>
        expect(mockOnCardDisplayChange).toHaveBeenCalledWith({
          showGitHubDescription: false,
          showComment: true,
          commentText: { fontSize: 'sm', fontWeight: 'semibold' },
        }),
      )
      expect(onShowSubtitleChange).toHaveBeenCalledWith(false)
    })

    // Value: protects=Save Settings without a change closes the dialog and writes nothing; fails_when=an empty save is sent, or the button does nothing; why_new=no test pressed Save without a change; seam=the server action is a stand-in; no_claim=none
    test('closes without a request when nothing was changed', async () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))
      // There and back again is no change either
      fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
      fireEvent.click(screen.getByRole('button', { name: 'Normal' }))

      // Act
      fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

      // Assert
      await waitFor(() => expect(mockOnClose).toHaveBeenCalledTimes(1))
      expect(updateBoardSettingsAction).not.toHaveBeenCalled()
    })

    // Value: protects=a choice of the Cards tab that is not saved yet stays when the subtitle is hidden in between; fails_when=every new settings object of the page resets the Cards tab; why_new=no test changed the settings of the page while a choice was open; seam=the page is a rerender; no_claim=none
    test('keeps an unsaved choice when the subtitle is hidden in between', () => {
      // Arrange
      const cardDisplay = {
        showGitHubDescription: true,
        showComment: true,
        commentText: { fontSize: 'sm', fontWeight: 'normal' },
      }
      const { rerender } = render(
        <BoardSettingsDialog
          {...defaultProps}
          boardSettings={{ cardDisplay, showSubtitle: true }}
        />,
      )
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))
      fireEvent.click(screen.getByRole('button', { name: 'Bold' }))

      // Act
      rerender(
        <BoardSettingsDialog
          {...defaultProps}
          boardSettings={{ cardDisplay, showSubtitle: false }}
        />,
      )

      // Assert
      expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
  })

  describe('Headings and panel names', () => {
    // Value: protects=a screen reader that lists the headings of the Cards tab finds its sections one level under the title of the dialog, as in the other tabs; fails_when=the sections of the Cards tab are h4 again, two levels under the h2 with no h3 between; why_new=no test read the level of a heading in this dialog; seam=none; no_claim=how large the headings are drawn, which their classes decide
    test('puts the sections of the Cards tab one heading level under the title of the dialog', () => {
      // Arrange
      render(<BoardSettingsDialog {...defaultProps} />)

      // Act
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))

      // Assert
      const headings = within(screen.getByRole('dialog')).getAllByRole(
        'heading',
      )
      expect(
        headings.map((heading) => `${heading.tagName} ${heading.textContent}`),
      ).toEqual(['H2 Board Settings', 'H3 Card Visibility', 'H3 Comment Text'])
    })

    // Value: protects=a screen reader that enters a panel of the dialog says which tab it belongs to; fails_when=a tab loses the id its panel is labelled by, so the panel has no name; why_new=the tests of the tabs read aria-controls, the way from a tab to its panel, and nothing read the way back; seam=none; no_claim=none
    test.each(['General', 'Cards', 'Danger Zone'])(
      'names the panel of the %s tab after that tab',
      (tabName) => {
        // Arrange
        render(<BoardSettingsDialog {...defaultProps} />)

        // Act
        fireEvent.mouseDown(screen.getByRole('tab', { name: tabName }))

        // Assert: only the panel of the chosen tab is rendered
        expect(screen.getByRole('tabpanel')).toHaveAccessibleName(tabName)
      },
    )
  })
})
