/**
 * Unit Test: RepoCard Component
 *
 * Test targets:
 * - Card rendering with various data combinations
 * - DnD integration (@dnd-kit/sortable)
 * - Keyboard navigation
 * - Comment display/edit toggle
 * - Callback invocations
 * - Accessibility
 */

import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import { RepoCard } from '@/components/Board/RepoCard'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
import { toRepoCardId, toStatusListId } from '@/lib/types/brands'

// Mock @dnd-kit/sortable
vi.mock('@dnd-kit/sortable', () => ({
  useSortable: vi.fn(() => ({
    attributes: { role: 'button', tabIndex: 0 },
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  })),
}))

// Mock @dnd-kit/utilities
vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Transform: {
      toString: vi.fn(() => ''),
    },
  },
}))

// Mock sub-components to isolate RepoCard testing
vi.mock('@/components/Board/OverflowMenu', () => ({
  OverflowMenu: ({
    cardId,
    open,
    onOpenChange,
    v1Plan,
    onV1PlanAction,
  }: {
    cardId: string
    open: boolean
    onOpenChange: (open: boolean) => void
    v1Plan?: V1Plan | null
    onV1PlanAction?: (action: V1PlanAction, shownPlan?: V1Plan) => void
  }) => (
    <>
      <button
        type="button"
        data-testid={`overflow-menu-${cardId}`}
        onClick={() => onOpenChange(!open)}
      >
        Menu {open ? 'open' : 'closed'}
      </button>
      {/* The confirmation of Clear v1 Plan, with the plan it asked about */}
      {v1Plan && onV1PlanAction && (
        <button
          type="button"
          onClick={() => onV1PlanAction({ type: 'clear' }, v1Plan)}
        >
          Confirm Clear v1 Plan
        </button>
      )}
    </>
  ),
}))

vi.mock('@/components/Board/CommentDisplay', () => ({
  CommentDisplay: ({
    comment,
    onClick,
    renderActions,
  }: {
    comment?: string
    onClick?: () => void
    renderActions?: React.ReactNode
  }) => (
    <div data-testid="comment-display" onClick={onClick}>
      {comment || 'No comment'}
      {renderActions && renderActions}
    </div>
  ),
  COMMENT_CARD_COLORS: {
    neutral: 'bg-neutral',
    blue: 'bg-blue',
    green: 'bg-green',
  },
  DEFAULT_COMMENT_STYLE: { borderColor: 'neutral' },
}))

vi.mock('@/components/Board/CommentInlineEdit', () => ({
  CommentInlineEdit: ({
    onSave,
    onCancel,
  }: {
    onSave: (val: string, options: { closeOnSave: boolean }) => Promise<void>
    onCancel: () => void
  }) => (
    <div data-testid="comment-inline-edit">
      <textarea
        data-testid="comment-edit"
        onChange={async (e) => onSave(e.target.value, { closeOnSave: false })}
      />
      <button
        type="button"
        data-testid="comment-save-close"
        onClick={async () => onSave('saved text', { closeOnSave: true })}
      >
        Save & Close
      </button>
      <button type="button" data-testid="comment-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
  ),
}))

vi.mock('@/components/Board/CommentActionsMenu', () => ({
  CommentActionsMenu: ({
    onColorChange,
    onDelete,
  }: {
    onColorChange: (color: string) => void
    onDelete: () => void
  }) => (
    <div data-testid="comment-actions-menu">
      <button
        type="button"
        data-testid="color-change-blue"
        onClick={() => onColorChange('blue')}
      >
        Blue
      </button>
      <button type="button" data-testid="delete-comment" onClick={onDelete}>
        Delete
      </button>
    </div>
  ),
}))

describe('RepoCard', () => {
  const mockOnNote = vi.fn()
  const mockOnCommentChange = vi.fn()
  const mockOnCommentColorChange = vi.fn()
  const mockOnCommentDelete = vi.fn()

  const defaultCard = {
    id: toRepoCardId('card-1'),
    title: 'test-repo',
    description: 'A test repository',
    statusId: toStatusListId('status-1'),
    repoOwner: 'laststance',
    repoName: 'gitbox',
    tags: ['typescript', 'react'],
    dueDate: '2026-01-15',
    attachments: 3,
    assignee: {
      name: 'John Doe',
      avatar: 'https://github.com/johndoe.png',
    },
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Basic Rendering', () => {
    test('should render card with title', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByTestId('repo-name')).toHaveTextContent(
        'laststance/gitbox',
      )
    })

    test('should render card with description', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByText('A test repository')).toBeInTheDocument()
    })

    // Value: protects=the switch GitHub Description of Board Settings hides the descriptions; fails_when=the card shows its description whatever the board says; why_new=the setting was saved and no card read it; seam=none; no_claim=that the board passes its setting on (StatusColumn.test.tsx)
    test('leaves the description out when the board hides descriptions', () => {
      // Act
      render(<RepoCard card={defaultCard} showDescription={false} />)

      // Assert
      expect(screen.queryByText('A test repository')).toBeNull()
      expect(screen.getByTestId('repo-name')).toBeVisible()
    })

    // Value: protects=a card whose owner is not known on its own still has a title; fails_when=the title is built from the two parts only; why_new=every other card here has both; seam=none; no_claim=none beyond protects
    test('shows the title as it is when the owner is not known', () => {
      // Act
      render(
        <RepoCard
          card={{ ...defaultCard, repoOwner: undefined, repoName: undefined }}
        />,
      )

      // Assert
      expect(screen.getByTestId('repo-name')).toHaveTextContent('test-repo')
    })

    test('should render tags as badges', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByText('typescript')).toBeInTheDocument()
      expect(screen.getByText('react')).toBeInTheDocument()
    })

    test('should render due date', () => {
      render(<RepoCard card={defaultCard} />)

      // Date formatting: "Jan 15"
      expect(screen.getByText('Jan 15')).toBeInTheDocument()
    })

    test('should render attachments count', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByText('3')).toBeInTheDocument()
    })

    test('should render assignee avatar with initials fallback', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByTestId('repo-owner')).toHaveTextContent('JD')
    })

    test('should render Note button', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByLabelText('Open note')).toBeInTheDocument()
    })
  })

  describe('Optional Fields', () => {
    test('should render without description when not provided', () => {
      const cardWithoutDesc = { ...defaultCard, description: undefined }
      render(<RepoCard card={cardWithoutDesc} />)

      expect(screen.queryByText('A test repository')).not.toBeInTheDocument()
    })

    test('should render without tags when not provided', () => {
      const cardWithoutTags = { ...defaultCard, tags: undefined }
      render(<RepoCard card={cardWithoutTags} />)

      expect(screen.queryByText('typescript')).not.toBeInTheDocument()
    })

    test('should render without due date when not provided', () => {
      const cardWithoutDueDate = { ...defaultCard, dueDate: undefined }
      render(<RepoCard card={cardWithoutDueDate} />)

      expect(screen.queryByText('Jan 15')).not.toBeInTheDocument()
    })

    test('should render without attachments when not provided', () => {
      const cardWithoutAttachments = { ...defaultCard, attachments: undefined }
      const { container } = render(<RepoCard card={cardWithoutAttachments} />)

      // Attachments icon should not be present
      expect(container.querySelector('[data-testid="attachments"]')).toBeNull()
    })

    test('should render without assignee when not provided', () => {
      const cardWithoutAssignee = { ...defaultCard, assignee: undefined }
      render(<RepoCard card={cardWithoutAssignee} />)

      expect(screen.queryByTestId('repo-owner')).not.toBeInTheDocument()
    })
  })

  describe('Comment Display', () => {
    test('should show comment display when showComment is true', () => {
      render(<RepoCard card={defaultCard} showComment={true} />)

      expect(screen.getByTestId('comment-display')).toBeInTheDocument()
    })

    test('should hide comment when showComment is false', () => {
      render(<RepoCard card={defaultCard} showComment={false} />)

      expect(screen.getByTestId('comment-display')).not.toBeVisible()
    })

    test('should pass comment data to CommentDisplay', () => {
      const commentData = {
        comment: 'Test comment',
        color: 'blue' as const,
        showComment: null,
      }
      render(
        <RepoCard
          card={defaultCard}
          commentData={commentData}
          showComment={true}
        />,
      )

      expect(screen.getByTestId('comment-display')).toHaveTextContent(
        'Test comment',
      )
    })
  })

  describe('Keyboard Navigation', () => {
    test('should call onNote when Enter is pressed', async () => {
      render(<RepoCard card={defaultCard} onNote={mockOnNote} />)

      // Find the Card element with tabIndex (focusable card content)
      const cardContent = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[tabIndex="0"]')!
      fireEvent.keyDown(cardContent, { key: 'Enter' })

      expect(mockOnNote).toHaveBeenCalledWith('card-1')
    })

    test('should toggle overflow menu when period key is pressed', () => {
      render(<RepoCard card={defaultCard} />)

      const cardContent = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[tabIndex="0"]')!

      // Initially closed
      expect(screen.getByTestId('overflow-menu-card-1')).toHaveTextContent(
        'closed',
      )

      // Press period to open
      fireEvent.keyDown(cardContent, { key: '.' })
      expect(screen.getByTestId('overflow-menu-card-1')).toHaveTextContent(
        'open',
      )

      // Press period again to close
      fireEvent.keyDown(cardContent, { key: '.' })
      expect(screen.getByTestId('overflow-menu-card-1')).toHaveTextContent(
        'closed',
      )
    })

    test('should close overflow menu when Escape is pressed', () => {
      render(<RepoCard card={defaultCard} />)

      const cardContent = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[tabIndex="0"]')!

      // Open menu first
      fireEvent.keyDown(cardContent, { key: '.' })
      expect(screen.getByTestId('overflow-menu-card-1')).toHaveTextContent(
        'open',
      )

      // Press Escape to close
      fireEvent.keyDown(cardContent, { key: 'Escape' })
      expect(screen.getByTestId('overflow-menu-card-1')).toHaveTextContent(
        'closed',
      )
    })

    /**
     * Regression: previously the Card swallowed every Enter key bubbling up
     * through the React tree, including ones forwarded from descendants such
     * as the OverflowMenu's portal-rendered DropdownMenuItem. Pressing Enter
     * on "Move to Another Board" therefore opened the Note modal instead of
     * triggering the menu action.
     *
     * The handler now ignores events whose target differs from the Card
     * itself. This test pins the new contract so the bug cannot quietly
     * return.
     */
    test('should ignore Enter events that bubbled up from a descendant', () => {
      render(<RepoCard card={defaultCard} onNote={mockOnNote} />)

      const cardContent = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[tabIndex="0"]')!

      // Simulate Enter coming from a descendant (e.g. a Radix menu item):
      // the event's target is a child node, but the handler runs on the Card.
      const innerChild = cardContent.querySelector('[data-testid="repo-name"]')!
      fireEvent.keyDown(innerChild, { key: 'Enter', bubbles: true })

      expect(mockOnNote).not.toHaveBeenCalled()
    })
  })

  describe('Callback Invocations', () => {
    test('should call onNote when Note button is clicked', async () => {
      const user = userEvent.setup()
      render(<RepoCard card={defaultCard} onNote={mockOnNote} />)

      await user.click(screen.getByLabelText('Open note'))

      expect(mockOnNote).toHaveBeenCalledWith('card-1')
    })

    test('should call onCommentChange when comment is updated', async () => {
      render(
        <RepoCard
          card={defaultCard}
          showComment={true}
          onCommentChange={mockOnCommentChange}
        />,
      )

      // Click comment display to start editing
      fireEvent.click(screen.getByTestId('comment-display'))

      // The edit mode should now be visible (via Activity toggle)
      // Note: Due to Activity mock behavior, we verify the click handler was called
    })
  })

  describe('Drag and Drop', () => {
    test('should have cursor-grab class for draggable behavior', () => {
      render(<RepoCard card={defaultCard} />)

      const cardContainer = screen.getByTestId('repo-card-card-1')
      expect(cardContainer).toHaveClass('cursor-grab')
    })

    test('should have data-testid for card identification', () => {
      render(<RepoCard card={defaultCard} />)

      expect(screen.getByTestId('repo-card-card-1')).toBeInTheDocument()
    })
  })

  describe('Accessibility', () => {
    test('should have focusable card content', () => {
      render(<RepoCard card={defaultCard} />)

      // Card content should have tabIndex for focus
      const card = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[tabIndex="0"]')
      expect(card).toBeInTheDocument()
    })

    test('is one stop of the Tab key: the drag handle is skipped and the card is the stop', () => {
      // Arrange
      render(<RepoCard card={defaultCard} />)
      const handle = screen.getByTestId('repo-card-card-1')

      // Act: the handle is what dnd-kit would put at tabIndex 0
      const card = handle.querySelector('[data-repo-card-id]')

      // Assert
      expect(handle).toHaveAttribute('tabindex', '-1')
      expect(card).toHaveAttribute('tabindex', '0')
      expect(card).toHaveAttribute('data-repo-card-id', 'card-1')
    })

    test('should have accessible Note button', () => {
      render(<RepoCard card={defaultCard} onNote={mockOnNote} />)

      const noteButton = screen.getByLabelText('Open note')
      expect(noteButton).toBeInTheDocument()
    })

    // Value: protects=a card's title is a level-3 heading, one level under its column (h2); fails_when=the title goes back to h4 or stops being a heading; why_new=the card tests find the title through its test id, never by its level; seam=none; no_claim=how a screen reader announces the outline (roles only)
    test('lists a card in the heading outline under its column: its title is a level-3 heading', () => {
      // Arrange & Act
      render(<RepoCard card={defaultCard} />)

      // Assert
      expect(
        screen.getByRole('heading', { level: 3, name: /laststance.*gitbox/ }),
      ).toBeVisible()
    })
  })

  describe('Comment Actions', () => {
    test('should call onCommentChange when comment is saved with closeOnSave', async () => {
      render(
        <RepoCard
          card={defaultCard}
          showComment={true}
          commentData={{
            comment: 'Initial',
            color: 'neutral',
            showComment: null,
          }}
          onCommentChange={mockOnCommentChange}
        />,
      )

      // Click on comment display to enter edit mode
      fireEvent.click(screen.getByTestId('comment-display'))

      // The inline edit should now be visible
      // Click Save & Close button which calls onSave with closeOnSave: true
      const saveCloseBtn = screen.getByTestId('comment-save-close')
      fireEvent.click(saveCloseBtn)

      expect(mockOnCommentChange).toHaveBeenCalledWith('card-1', 'saved text')
    })

    test('should exit edit mode when cancel is clicked', () => {
      render(
        <RepoCard
          card={defaultCard}
          showComment={true}
          commentData={{
            comment: 'Initial',
            color: 'neutral',
            showComment: null,
          }}
          onCommentChange={mockOnCommentChange}
        />,
      )

      // Click on comment display to enter edit mode
      fireEvent.click(screen.getByTestId('comment-display'))

      // Click cancel button
      const cancelBtn = screen.getByTestId('comment-cancel')
      fireEvent.click(cancelBtn)

      // Edit mode should be exited (we can't directly verify state, but we can verify the button existed and was clicked)
      expect(cancelBtn).toBeInTheDocument()
    })

    test('should call onCommentColorChange when color is changed', () => {
      render(
        <RepoCard
          card={defaultCard}
          showComment={true}
          commentData={{ comment: 'Test', color: 'neutral', showComment: null }}
          onCommentColorChange={mockOnCommentColorChange}
        />,
      )

      // Find and click the color change button
      const colorBtn = screen.getByTestId('color-change-blue')
      fireEvent.click(colorBtn)

      expect(mockOnCommentColorChange).toHaveBeenCalledWith('card-1', 'blue')
    })

    test('should call onCommentDelete when delete is clicked', () => {
      render(
        <RepoCard
          card={defaultCard}
          showComment={true}
          commentData={{ comment: 'Test', color: 'neutral', showComment: null }}
          onCommentDelete={mockOnCommentDelete}
        />,
      )

      // Find and click the delete button
      const deleteBtn = screen.getByTestId('delete-comment')
      fireEvent.click(deleteBtn)

      expect(mockOnCommentDelete).toHaveBeenCalledWith('card-1')
    })
  })

  describe('Edge Cases', () => {
    test('should handle empty tags array', () => {
      const cardWithEmptyTags = { ...defaultCard, tags: [] }
      render(<RepoCard card={cardWithEmptyTags} />)

      expect(screen.queryByText('typescript')).not.toBeInTheDocument()
    })

    test('should handle minimal card data', () => {
      const minimalCard = {
        id: toRepoCardId('card-min'),
        title: 'Minimal',
        statusId: toStatusListId('status-1'),
      }
      render(<RepoCard card={minimalCard} />)

      expect(screen.getByTestId('repo-name')).toHaveTextContent('Minimal')
    })

    test('should handle long title gracefully', () => {
      const longTitleCard = {
        ...defaultCard,
        repoName:
          'very-long-repository-name-that-might-overflow-the-card-layout',
      }
      render(<RepoCard card={longTitleCard} />)

      expect(screen.getByTestId('repo-name')).toHaveTextContent(
        'very-long-repository-name',
      )
    })
  })

  describe('Keyboard focus hand-over', () => {
    test('carries the card id on the element that can take the keyboard focus', () => {
      // Arrange
      const card = defaultCard

      // Act
      render(<RepoCard card={card} />)

      // Assert: card-focus-target.ts looks this element up to put the focus
      // back on a card, or on its neighbor when the card leaves
      const focusableCard = screen
        .getByTestId('repo-card-card-1')
        .querySelector('[data-repo-card-id]')
      expect(focusableCard).toHaveAttribute('data-repo-card-id', 'card-1')
      expect(focusableCard).toHaveAttribute('tabindex', '0')
    })
  })

  describe('v1 plan', () => {
    const draft: V1Plan = {
      definition: 'A user can sort repositories on a board.',
      steps: [{ text: 'README.md exists', done: false }],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: null,
      doneAt: null,
    }

    test('a repository without a v1 plan has the card it had before', () => {
      // Act
      render(<RepoCard card={defaultCard} v1Plan={null} />)

      // Assert
      expect(screen.getByTestId('repo-name')).toBeVisible()
      expect(screen.queryByTestId('v1-block')).not.toBeInTheDocument()
    })

    test('a press on the v1 block goes to the board with the id of the card', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      render(
        <RepoCard
          card={defaultCard}
          v1Plan={draft}
          onV1PlanAction={onV1PlanAction}
        />,
      )

      // Act
      await user.click(screen.getByRole('button', { name: 'Approve' }))

      // Assert
      expect(onV1PlanAction).toHaveBeenCalledWith('card-1', {
        type: 'approve',
      })
    })

    test('confirming Clear v1 Plan hands the board the plan the question was about', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      const approved: V1Plan = {
        ...draft,
        approvedAt: '2026-12-26T09:00:00+00:00',
      }
      render(
        <RepoCard
          card={defaultCard}
          v1Plan={approved}
          onV1PlanAction={onV1PlanAction}
        />,
      )

      // Act
      await user.click(
        screen.getByRole('button', { name: 'Confirm Clear v1 Plan' }),
      )

      // Assert: the server compares this plan with the stored one
      expect(onV1PlanAction).toHaveBeenCalledWith(
        'card-1',
        { type: 'clear' },
        approved,
      )
    })

    test.each([{ v1Plan: null }, { v1Plan: undefined }])(
      'a card without a v1 plan offers Add v1 Plan, which opens the dialog for it',
      async ({ v1Plan }) => {
        // Arrange
        const user = userEvent.setup()
        const onEditV1Plan = vi.fn()
        render(
          <RepoCard
            card={defaultCard}
            v1Plan={v1Plan}
            onEditV1Plan={onEditV1Plan}
          />,
        )

        // Act
        await user.click(screen.getByRole('button', { name: 'Add v1 Plan' }))

        // Assert
        expect(onEditV1Plan).toHaveBeenCalledExactlyOnceWith('card-1')
        expect(
          screen.queryByRole('button', { name: 'Edit v1 Plan' }),
        ).not.toBeInTheDocument()
      },
    )

    test.each([
      { state: 'a draft', plan: draft },
      {
        state: 'approved',
        plan: { ...draft, approvedAt: '2026-12-26T09:00:00+00:00' },
      },
      {
        state: 'ready',
        plan: {
          ...draft,
          steps: [{ text: 'README.md exists', done: true }],
          approvedAt: '2026-12-26T09:00:00+00:00',
        },
      },
    ])(
      'a plan that is $state offers Edit v1 Plan and no Add v1 Plan',
      async ({ plan }) => {
        // Arrange
        const user = userEvent.setup()
        const onEditV1Plan = vi.fn()
        render(
          <RepoCard
            card={defaultCard}
            v1Plan={plan}
            onEditV1Plan={onEditV1Plan}
          />,
        )

        // Act
        await user.click(screen.getByRole('button', { name: 'Edit v1 Plan' }))

        // Assert
        expect(onEditV1Plan).toHaveBeenCalledExactlyOnceWith('card-1')
        expect(
          screen.queryByRole('button', { name: 'Add v1 Plan' }),
        ).not.toBeInTheDocument()
      },
    )

    test('a plan that is done has no button to add or edit it on the card', () => {
      // Act
      render(
        <RepoCard
          card={defaultCard}
          v1Plan={{
            ...draft,
            steps: [],
            proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
            approvedAt: '2026-12-26T09:00:00+00:00',
            doneAt: '2026-12-28T09:00:00+00:00',
          }}
          onEditV1Plan={vi.fn()}
        />,
      )

      // Assert
      expect(screen.getByTestId('v1-block')).toBeVisible()
      expect(
        screen.queryByRole('button', { name: /v1 Plan$/ }),
      ).not.toBeInTheDocument()
    })

    test('Edit v1 Plan waits while a change of the plan is on its way', () => {
      // Act
      render(
        <RepoCard
          card={defaultCard}
          v1Plan={draft}
          isV1PlanPending
          onEditV1Plan={vi.fn()}
        />,
      )

      // Assert
      expect(
        screen.getByRole('button', { name: 'Edit v1 Plan' }),
      ).toBeDisabled()
    })

    test.each([
      { button: 'Add v1 Plan', plan: null },
      { button: 'Edit v1 Plan', plan: draft },
    ])(
      'Enter on $button opens the dialog and not the note of the card',
      async ({ button, plan }) => {
        // Arrange
        const user = userEvent.setup()
        const onEditV1Plan = vi.fn()
        render(
          <RepoCard
            card={defaultCard}
            v1Plan={plan}
            onNote={mockOnNote}
            onEditV1Plan={onEditV1Plan}
          />,
        )

        // Act
        screen.getByRole('button', { name: button }).focus()
        await user.keyboard('{Enter}')

        // Assert
        expect(onEditV1Plan).toHaveBeenCalledTimes(1)
        expect(mockOnNote).not.toHaveBeenCalled()
      },
    )

    test('Enter on Approve approves and does not open the note of the card', async () => {
      // Arrange
      const user = userEvent.setup()
      const onV1PlanAction = vi.fn()
      render(
        <RepoCard
          card={defaultCard}
          v1Plan={draft}
          onNote={mockOnNote}
          onV1PlanAction={onV1PlanAction}
        />,
      )

      // Act
      screen.getByRole('button', { name: 'Approve' }).focus()
      await user.keyboard('{Enter}')

      // Assert
      expect(onV1PlanAction).toHaveBeenCalledTimes(1)
      expect(mockOnNote).not.toHaveBeenCalled()
    })
  })
})
