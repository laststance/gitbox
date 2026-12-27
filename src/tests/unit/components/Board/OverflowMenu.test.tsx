/**
 * Unit Test: OverflowMenu Component
 *
 * Test targets:
 * - Menu rendering and open/close behavior
 * - Board menu items (Move to Another Board, Remove from Board)
 * - URL opening functionality
 * - Remove from Board confirmation dialog
 * - Callback invocations
 * - Accessibility
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { OverflowMenu } from '@/components/Board/OverflowMenu'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
import { toRepoCardId, type RepoCardId } from '@/lib/types/brands'

/** A plan an agent wrote and nobody approved. */
const DRAFT: V1Plan = {
  definition: 'A user can sort repositories on a board.',
  steps: [{ text: 'README.md exists', done: false }],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const APPROVED: V1Plan = { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' }

/**
 * One column with the cards card-1 (laststance/gitbox, with its menu) and
 * card-2 (laststance/docs), marked the way the board page marks them. The
 * menu opens and closes as on the page.
 */
const ColumnWithCardMenu = memo(function ColumnWithCardMenu({
  onRemove,
  v1Plan,
  onV1PlanAction,
}: {
  onRemove?: (cardId: RepoCardId) => void
  v1Plan?: V1Plan
  onV1PlanAction?: (action: V1PlanAction, shownPlan?: V1Plan) => void
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  return (
    <div data-status-column-id="status-1">
      <div
        tabIndex={0}
        data-repo-card-id="card-1"
        aria-label="laststance/gitbox"
      >
        <OverflowMenu
          cardId={toRepoCardId('card-1')}
          repoOwner="laststance"
          repoName="gitbox"
          open={isMenuOpen}
          onOpenChange={(open) => setIsMenuOpen(open)}
          onRemove={onRemove}
          v1Plan={v1Plan}
          onV1PlanAction={onV1PlanAction}
        />
      </div>
      <div
        tabIndex={0}
        data-repo-card-id="card-2"
        aria-label="laststance/docs"
      />
    </div>
  )
})

describe('OverflowMenu', () => {
  const mockOnMoveToAnotherBoard = vi.fn()
  const mockOnRemove = vi.fn()
  const mockOnOpenChange = vi.fn()

  // Mock window.open
  const mockWindowOpen = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('open', mockWindowOpen)
  })

  const defaultProps = {
    cardId: toRepoCardId('card-1'),
    repoOwner: 'laststance',
    repoName: 'gitbox',
    open: false,
    onOpenChange: mockOnOpenChange,
  }

  test('Open in Project Cockpit leads to the details of this repository', () => {
    // Act
    render(<OverflowMenu {...defaultProps} open />)

    // Assert
    expect(
      screen.getByRole('menuitem', { name: 'Open in Project Cockpit' }),
    ).toHaveAttribute('href', '/cockpit?repo=laststance%2Fgitbox')
  })

  describe('Menu Trigger', () => {
    test('should render menu trigger button', () => {
      render(<OverflowMenu {...defaultProps} />)

      const trigger = screen.getByTestId('overflow-menu-trigger-card-1')
      expect(trigger).toBeInTheDocument()
    })

    test('names the menu button after the repository of its card, owner included', () => {
      // Arrange & Act
      render(<OverflowMenu {...defaultProps} />)

      // Assert: a board has one menu button per card, so each says whose it is
      expect(
        screen.getByRole('button', { name: 'Open menu for laststance/gitbox' }),
      ).toBeVisible()
    })

    test('tells apart the menu buttons of two repositories with the same name', () => {
      // Arrange & Act: two owners, one repository name, on the same board
      render(
        <>
          <OverflowMenu {...defaultProps} />
          <OverflowMenu
            {...defaultProps}
            cardId={toRepoCardId('card-2')}
            repoOwner="ryota-murakami"
          />
        </>,
      )

      // Assert
      expect(
        screen.getByRole('button', { name: 'Open menu for laststance/gitbox' }),
      ).toBeVisible()
      expect(
        screen.getByRole('button', {
          name: 'Open menu for ryota-murakami/gitbox',
        }),
      ).toBeVisible()
    })

    test('names the menu button after the repository alone when the card has no owner', () => {
      // Arrange & Act
      render(<OverflowMenu {...defaultProps} repoOwner={undefined} />)

      // Assert
      expect(
        screen.getByRole('button', { name: 'Open menu for gitbox' }),
      ).toBeVisible()
    })

    test('names the menu button "Open menu" when the card has no repository name', () => {
      // Arrange & Act
      render(<OverflowMenu {...defaultProps} repoName={undefined} />)

      // Assert
      expect(screen.getByRole('button', { name: 'Open menu' })).toBeVisible()
    })

    test('should open menu when trigger is clicked', async () => {
      const user = userEvent.setup()
      render(<OverflowMenu {...defaultProps} />)

      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))

      expect(mockOnOpenChange).toHaveBeenCalledWith(true)
    })
  })

  describe('Menu Content', () => {
    test('should render Open on GitHub item when repoOwner and repoName are provided', () => {
      render(<OverflowMenu {...defaultProps} open={true} />)

      expect(screen.getByText('Open on GitHub')).toBeInTheDocument()
    })

    test('should not render Open on GitHub when owner/name is missing', async () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          repoOwner={undefined}
          repoName={undefined}
        />,
      )

      expect(screen.queryByText('Open on GitHub')).not.toBeInTheDocument()
    })

    test('should render Move to Another Board when the callback is provided', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
        />,
      )

      expect(screen.getByText('Move to Another Board')).toBeInTheDocument()
    })

    test('shows Refresh from GitHub when the card can be refreshed', () => {
      const onRefresh = vi.fn()
      render(
        <OverflowMenu {...defaultProps} open={true} onRefresh={onRefresh} />,
      )

      expect(screen.getByText('Refresh from GitHub')).toBeVisible()
    })

    test('asks GitHub again for the card that was chosen', async () => {
      const user = userEvent.setup()
      const onRefresh = vi.fn()
      render(
        <OverflowMenu {...defaultProps} open={true} onRefresh={onRefresh} />,
      )

      await user.click(screen.getByText('Refresh from GitHub'))

      expect(onRefresh).toHaveBeenCalledWith(toRepoCardId('card-1'))
    })

    test('should render Remove from Board when the callback is provided', () => {
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      expect(screen.getByText('Remove from Board')).toBeInTheDocument()
    })
  })

  describe('Optional URLs', () => {
    test('should render Production URL when provided', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          productionUrl="https://gitbox.example.com"
        />,
      )

      expect(screen.getByText('Open Production URL')).toBeInTheDocument()
    })

    test('should render Tracking dashboard when provided', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          trackingUrl="https://tracking.example.com"
        />,
      )

      expect(screen.getByText('Open Tracking dashboard')).toBeInTheDocument()
    })

    test('should render Supabase dashboard when provided', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          supabaseUrl="https://supabase.example.com"
        />,
      )

      expect(screen.getByText('Open Supabase dashboard')).toBeInTheDocument()
    })
  })

  describe('URL Opening', () => {
    test('links Open on GitHub to the repository page in a new tab', () => {
      // Arrange
      render(<OverflowMenu {...defaultProps} open={true} />)

      // Act
      const item = screen.getByRole('menuitem', { name: 'Open on GitHub' })

      // Assert: the menuitem itself is the link — popup blockers neuter
      // window.open, never an anchor's own navigation
      expect(item.tagName).toBe('A')
      expect(item).toHaveAttribute(
        'href',
        'https://github.com/laststance/gitbox',
      )
      expect(item).toHaveAttribute('target', '_blank')
      expect(item).toHaveAttribute('rel', 'noopener noreferrer')
    })

    test('links Open Production URL to its URL in a new tab', () => {
      // Arrange
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          productionUrl="https://prod.example.com"
        />,
      )

      // Act
      const item = screen.getByRole('menuitem', {
        name: 'Open Production URL',
      })

      // Assert
      expect(item.tagName).toBe('A')
      expect(item).toHaveAttribute('href', 'https://prod.example.com')
      expect(item).toHaveAttribute('target', '_blank')
      expect(item).toHaveAttribute('rel', 'noopener noreferrer')
    })

    test('opens URLs through their links, never through window.open, which popup blockers swallow', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<OverflowMenu {...defaultProps} open={true} />)

      // Act
      await user.click(screen.getByRole('menuitem', { name: 'Open on GitHub' }))

      // Assert: AdGuard's prevent-window-open scriptlet returns null for
      // window.open — a menu built on it can open nothing
      expect(mockWindowOpen).not.toHaveBeenCalled()
    })
  })

  describe('Callback Invocations', () => {
    test('should call onMoveToAnotherBoard when clicked', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
        />,
      )

      await user.click(screen.getByText('Move to Another Board'))

      expect(mockOnMoveToAnotherBoard).toHaveBeenCalledWith('card-1')
    })
  })

  describe('Remove from Board Confirmation Dialog', () => {
    test('should open delete dialog when Remove from Board is clicked', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      await user.click(screen.getByText('Remove from Board'))

      // Dialog should now be visible
      await waitFor(() => {
        expect(
          screen.getByText('Remove Repository from Board?'),
        ).toBeInTheDocument()
      })
    })

    test('should show repository name in delete confirmation', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      await user.click(screen.getByText('Remove from Board'))

      await waitFor(() => {
        expect(screen.getByText('laststance/gitbox')).toBeInTheDocument()
      })
    })

    // Value: protects=the dialog tells the truth about what removal keeps (issue #216); fails_when=the copy says the note is deleted again; why_new=updated with the rule; seam=none; no_claim=that the database keeps the memory (repository-memory.spec.ts)
    test('tells the user that the note, links and comment are kept for when the repository is added again', async () => {
      // Arrange
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      // Act
      await user.click(screen.getByText('Remove from Board'))

      // Assert
      const confirmation = await screen.findByRole('alertdialog')
      expect(confirmation).toBeVisible()
      expect(confirmation).toHaveTextContent(
        'Its note, links and comment are kept: they come back when you add the repository to a board again.',
      )
    })

    test('should call onRemove when confirmation is accepted', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      await user.click(screen.getByText('Remove from Board'))

      await waitFor(() => {
        expect(
          screen.getByText('Remove Repository from Board?'),
        ).toBeInTheDocument()
      })

      await user.click(screen.getByTestId('confirm-remove-card-1'))

      expect(mockOnRemove).toHaveBeenCalledWith('card-1')
    })

    test('should close dialog when Cancel is clicked', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      await user.click(screen.getByText('Remove from Board'))

      await waitFor(() => {
        expect(
          screen.getByText('Remove Repository from Board?'),
        ).toBeInTheDocument()
      })

      await user.click(screen.getByText('Cancel'))

      await waitFor(() => {
        expect(
          screen.queryByText('Remove Repository from Board?'),
        ).not.toBeInTheDocument()
      })
    })

    test('should not call onRemove when cancelled', async () => {
      const user = userEvent.setup()
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      await user.click(screen.getByText('Remove from Board'))

      await waitFor(() => {
        expect(
          screen.getByText('Remove Repository from Board?'),
        ).toBeInTheDocument()
      })

      await user.click(screen.getByText('Cancel'))

      expect(mockOnRemove).not.toHaveBeenCalled()
    })

    test('puts the keyboard focus on the next card of the column after a confirmed removal', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<ColumnWithCardMenu onRemove={mockOnRemove} />)
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Remove from Board'))

      // Act
      await user.click(await screen.findByTestId('confirm-remove-card-1'))

      // Assert
      await waitFor(() =>
        expect(screen.getByLabelText('laststance/docs')).toHaveFocus(),
      )
      expect(mockOnRemove).toHaveBeenCalledWith('card-1')
    })

    test('puts the keyboard focus back on the card when the removal is cancelled', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<ColumnWithCardMenu onRemove={mockOnRemove} />)
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Remove from Board'))

      // Act
      await user.click(await screen.findByRole('button', { name: 'Cancel' }))

      // Assert
      await waitFor(() =>
        expect(screen.getByLabelText('laststance/gitbox')).toHaveFocus(),
      )
      expect(mockOnRemove).not.toHaveBeenCalled()
    })
  })

  describe('comment item', () => {
    test.each([
      { isCommentShown: true, item: 'Hide Comment', other: 'Show Comment' },
      { isCommentShown: false, item: 'Show Comment', other: 'Hide Comment' },
    ])(
      'offers $item when the comment shown is $isCommentShown',
      async ({ isCommentShown, item, other }) => {
        // Arrange
        const user = userEvent.setup()
        const onToggleComment = vi.fn()
        render(
          <OverflowMenu
            {...defaultProps}
            open={true}
            isCommentShown={isCommentShown}
            onToggleComment={onToggleComment}
          />,
        )
        expect(
          screen.queryByRole('menuitem', { name: other }),
        ).not.toBeInTheDocument()

        // Act
        await user.click(screen.getByRole('menuitem', { name: item }))

        // Assert
        expect(onToggleComment).toHaveBeenCalledExactlyOnceWith('card-1')
      },
    )
  })

  describe('v1 plan items', () => {
    test.each([
      { state: 'a draft', v1Plan: DRAFT },
      { state: 'approved', v1Plan: APPROVED },
      {
        state: 'done',
        v1Plan: { ...APPROVED, steps: [], doneAt: '2026-12-28T09:00:00+00:00' },
      },
    ])(
      'Edit v1 Plan opens the plan of a card whose plan is $state',
      async ({ v1Plan }) => {
        // Arrange
        const user = userEvent.setup()
        const onEditV1Plan = vi.fn()
        render(
          <OverflowMenu
            {...defaultProps}
            open={true}
            v1Plan={v1Plan}
            onEditV1Plan={onEditV1Plan}
          />,
        )

        // Act
        await user.click(screen.getByRole('menuitem', { name: 'Edit v1 Plan' }))

        // Assert
        expect(onEditV1Plan).toHaveBeenCalledExactlyOnceWith('card-1')
      },
    )

    test('Edit v1 Plan stands above Clear v1 Plan', () => {
      // Act
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          v1Plan={DRAFT}
          onEditV1Plan={vi.fn()}
          onV1PlanAction={vi.fn()}
        />,
      )

      // Assert
      expect(
        screen
          .getAllByRole('menuitem')
          .map((item) => item.textContent)
          .slice(-2),
      ).toEqual(['Edit v1 Plan', 'Clear v1 Plan'])
    })

    test('Edit v1 Plan and Clear v1 Plan wait while a change of the plan is on its way', () => {
      // Act
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          v1Plan={DRAFT}
          isV1PlanPending
          onEditV1Plan={vi.fn()}
          onV1PlanAction={vi.fn()}
        />,
      )

      // Assert
      expect(
        screen.getByRole('menuitem', { name: 'Edit v1 Plan' }),
      ).toHaveAttribute('aria-disabled', 'true')
      expect(
        screen.getByRole('menuitem', { name: 'Clear v1 Plan' }),
      ).toHaveAttribute('aria-disabled', 'true')
    })

    test('a card without a plan has no v1 plan item', () => {
      // Act
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          v1Plan={null}
          onEditV1Plan={vi.fn()}
          onV1PlanAction={vi.fn()}
        />,
      )

      // Assert: the menu is open
      expect(
        screen.getByRole('menuitem', { name: 'Open on GitHub' }),
      ).toBeVisible()
      expect(
        screen.queryByRole('menuitem', { name: /v1 Plan$/ }),
      ).not.toBeInTheDocument()
    })
  })

  describe('Accessibility', () => {
    test('should have correct test IDs for automation', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
          onRemove={mockOnRemove}
        />,
      )

      expect(
        screen.getByTestId('overflow-menu-trigger-card-1'),
      ).toBeInTheDocument()
      expect(screen.getByTestId('overflow-menu')).toBeInTheDocument()
      expect(screen.getByTestId('open-github-card-1')).toBeInTheDocument()
      expect(
        screen.getByTestId('move-to-another-board-card-1'),
      ).toBeInTheDocument()
      expect(screen.getByTestId('remove-from-board-card-1')).toBeInTheDocument()
    })

    test('should have destructive styling on Remove button', () => {
      render(
        <OverflowMenu {...defaultProps} open={true} onRemove={mockOnRemove} />,
      )

      const removeButton = screen.getByTestId('remove-from-board-card-1')
      expect(removeButton).toHaveClass('text-destructive')
    })
  })

  describe('Separator Logic', () => {
    test('should render separator between URL items and actions', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
        />,
      )

      // Separator should be present (rendered as hr or role separator)
      const menu = screen.getByTestId('overflow-menu')
      const separators = menu.querySelectorAll('[role="separator"]')
      expect(separators.length).toBeGreaterThan(0)
    })
  })

  /**
   * Regression coverage for the dnd-kit + Radix Portal interaction bug.
   *
   * Background:
   * - `RepoCard` spreads `useSortable` `attributes` and `listeners` on its
   *   wrapper div, making the entire card a drag handle.
   * - Radix renders menu items inside a Portal. React still bubbles synthetic
   *   events from those portal children up through the React tree, so the
   *   `mousedown` of a menu item reached dnd-kit's `MouseSensor` on the card.
   *   `MouseSensor` then started a drag on small cursor jitter and
   *   suppressed the trailing `click`, leaving the menu item's `onClick`
   *   silently unfired.
   *
   * `OverflowMenu` mounts a `display: contents` wrapper that stops bubbling
   * for pointer / mouse / click / key events. These tests pin that contract.
   * The drag sensors of the board ask {@link mayStartDrag} themselves by now,
   * which also covers a finger (see may-start-drag.test.tsx and
   * e2e/logged-in/what-starts-a-drag.spec.ts): the wrapper is a second guard.
   */
  describe('Event Propagation Isolation (dnd-kit guard)', () => {
    test('should render an isolation wrapper that catches bubbling events', () => {
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
        />,
      )

      const isolation = screen.getByTestId('overflow-menu-isolation-card-1')
      expect(isolation).toBeInTheDocument()
      expect(isolation).toHaveClass('contents')
    })

    test('should stop click bubbling from menu items reaching draggable ancestor', async () => {
      const ancestorClickSpy = vi.fn()
      const ancestorPointerDownSpy = vi.fn()
      const ancestorMouseDownSpy = vi.fn()
      const user = userEvent.setup()

      render(
        // Simulates the draggable wrapper that `useSortable` injects on
        // `RepoCard`. If isolation regresses, these spies will fire.
        <div
          data-testid="draggable-ancestor"
          onClick={ancestorClickSpy}
          onPointerDown={ancestorPointerDownSpy}
          onMouseDown={ancestorMouseDownSpy}
        >
          <OverflowMenu
            {...defaultProps}
            open={true}
            onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
          />
        </div>,
      )

      await user.click(screen.getByTestId('move-to-another-board-card-1'))

      expect(mockOnMoveToAnotherBoard).toHaveBeenCalledWith('card-1')
      expect(ancestorClickSpy).not.toHaveBeenCalled()
      expect(ancestorPointerDownSpy).not.toHaveBeenCalled()
      expect(ancestorMouseDownSpy).not.toHaveBeenCalled()
    })

    test('should stop click bubbling when opening menu via the trigger', async () => {
      const ancestorClickSpy = vi.fn()
      const ancestorPointerDownSpy = vi.fn()
      const user = userEvent.setup()

      render(
        <div
          data-testid="draggable-ancestor"
          onClick={ancestorClickSpy}
          onPointerDown={ancestorPointerDownSpy}
        >
          <OverflowMenu
            {...defaultProps}
            onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
          />
        </div>,
      )

      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))

      expect(mockOnOpenChange).toHaveBeenCalledWith(true)
      expect(ancestorClickSpy).not.toHaveBeenCalled()
      expect(ancestorPointerDownSpy).not.toHaveBeenCalled()
    })

    test('should stop keyboard events bubbling from the menu trigger', async () => {
      const ancestorKeyDownSpy = vi.fn()
      const user = userEvent.setup()

      render(
        <div data-testid="draggable-ancestor" onKeyDown={ancestorKeyDownSpy}>
          <OverflowMenu
            {...defaultProps}
            onMoveToAnotherBoard={mockOnMoveToAnotherBoard}
          />
        </div>,
      )

      const trigger = screen.getByTestId('overflow-menu-trigger-card-1')
      trigger.focus()
      await user.keyboard('{Enter}')

      expect(ancestorKeyDownSpy).not.toHaveBeenCalled()
    })
  })

  describe('Clear v1 Plan', () => {
    test('is not offered for a repository without a v1 plan', () => {
      // Act
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          v1Plan={null}
          onV1PlanAction={vi.fn()}
        />,
      )

      // Assert
      expect(screen.getByText('Open on GitHub')).toBeVisible()
      expect(screen.queryByText('Clear v1 Plan')).not.toBeInTheDocument()
    })

    test('asks before it clears a draft too: the owner may have written it by hand', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      render(
        <ColumnWithCardMenu v1Plan={DRAFT} onV1PlanAction={onV1PlanAction} />,
      )
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Clear v1 Plan'))

      // Assert: nothing is cleared yet, and a draft has no approval to lose
      const confirmation = await screen.findByRole('alertdialog')
      expect(confirmation).toHaveTextContent(
        'This deletes the v1 plan of laststance/gitbox: its definition and its steps. Its note, links and comment are kept.',
      )
      expect(onV1PlanAction).not.toHaveBeenCalled()

      // Act
      await user.click(screen.getByTestId('confirm-clear-v1-plan-card-1'))

      // Assert
      expect(onV1PlanAction).toHaveBeenCalledTimes(1)
      expect(onV1PlanAction).toHaveBeenCalledWith({ type: 'clear' }, DRAFT)
    })

    test('asks before it clears a plan the owner approved, and says what goes and what stays', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      render(
        <ColumnWithCardMenu
          v1Plan={APPROVED}
          onV1PlanAction={onV1PlanAction}
        />,
      )
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Clear v1 Plan'))

      // Assert: nothing is cleared yet
      const confirmation = await screen.findByRole('alertdialog')
      expect(confirmation).toHaveTextContent(
        'This deletes the v1 plan of laststance/gitbox: its definition, its steps, your approval and the done date. Its note, links and comment are kept.',
      )
      expect(onV1PlanAction).not.toHaveBeenCalled()

      // Act
      await user.click(screen.getByTestId('confirm-clear-v1-plan-card-1'))

      // Assert
      expect(onV1PlanAction).toHaveBeenCalledTimes(1)
      expect(onV1PlanAction).toHaveBeenCalledWith({ type: 'clear' }, APPROVED)
    })

    test('confirming clears the plan the question was about, also when a fetch put another plan on the card meanwhile', async () => {
      // Arrange: the question is open, and a fetch brings the plan with its
      // step ticked by an agent
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      const { rerender } = render(
        <ColumnWithCardMenu
          v1Plan={APPROVED}
          onV1PlanAction={onV1PlanAction}
        />,
      )
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Clear v1 Plan'))
      await screen.findByRole('alertdialog')
      rerender(
        <ColumnWithCardMenu
          v1Plan={{
            ...APPROVED,
            steps: [{ text: 'README.md exists', done: true }],
          }}
          onV1PlanAction={onV1PlanAction}
        />,
      )

      // Act
      await user.click(screen.getByTestId('confirm-clear-v1-plan-card-1'))

      // Assert: the server compares this plan with the stored one
      expect(onV1PlanAction).toHaveBeenCalledWith({ type: 'clear' }, APPROVED)
    })

    test('Cancel keeps the plan and puts the keyboard focus back on the card', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      render(
        <ColumnWithCardMenu
          v1Plan={APPROVED}
          onV1PlanAction={onV1PlanAction}
        />,
      )
      await user.click(screen.getByTestId('overflow-menu-trigger-card-1'))
      await user.click(await screen.findByText('Clear v1 Plan'))

      // Act
      await user.click(await screen.findByRole('button', { name: 'Cancel' }))

      // Assert
      await waitFor(() =>
        expect(screen.getByLabelText('laststance/gitbox')).toHaveFocus(),
      )
      expect(onV1PlanAction).not.toHaveBeenCalled()
    })

    test('is disabled while another change of the plan is on its way', () => {
      // Act
      render(
        <OverflowMenu
          {...defaultProps}
          open={true}
          v1Plan={DRAFT}
          isV1PlanPending
          onV1PlanAction={vi.fn()}
        />,
      )

      // Assert
      expect(
        screen.getByRole('menuitem', { name: 'Clear v1 Plan' }),
      ).toHaveAttribute('aria-disabled', 'true')
    })
  })
})
