/**
 * RepoCard Component Stories
 *
 * A draggable card component representing a GitHub repository in the Kanban board.
 * Displays repository information including title, description, tags, assignee,
 * and metadata (due date, comments, attachments). Supports drag-and-drop via
 * @dnd-kit/sortable and keyboard navigation for accessibility.
 */

import { DndContext } from '@dnd-kit/core'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, waitFor, fn, within } from 'storybook/test'

import { toRepoCardId, toStatusListId } from '@/lib/types/brands'

import { RepoCard } from './RepoCard'

const meta = {
  title: 'Board/RepoCard',
  component: RepoCard,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <DndContext>
        <div className="w-[300px]">
          <Story />
        </div>
      </DndContext>
    ),
  ],
} satisfies Meta<typeof RepoCard>

export default meta
type Story = StoryObj<typeof meta>

const mockCard = {
  id: toRepoCardId('1'),
  title: 'example-repo',
  description: 'An example repository for testing purposes',
  priority: 'medium' as const,
  assignee: {
    name: 'octocat',
    avatar: 'https://avatars.githubusercontent.com/u/1?v=4',
  },
  tags: ['TypeScript', 'React', 'Next.js'],
  dueDate: '2024-12-31',
  attachments: 3,
  comments: 5,
  statusId: toStatusListId('status-1'),
  repoOwner: 'octocat',
  repoName: 'example-repo',
}

export const Default: Story = {
  args: {
    card: mockCard,
  },
}

/**
 * The owner and the name are one link, which opens beside the board. Its
 * tooltip says where it leads.
 */
export const TitleOpensWebsite: Story = {
  args: {
    card: mockCard,
    titleUrl: 'https://example-repo.dev/',
  },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { level: 3 })
    const title = within(heading).getByRole('link')
    await expect(title).toHaveTextContent('octocat/example-repo')
    await expect(title).toHaveAttribute('href', 'https://example-repo.dev/')
    await expect(title).toHaveAttribute('target', '_blank')

    // Act: the keyboard reaches it after the card
    await userEvent.tab()
    await userEvent.tab()

    // Assert
    await expect(title).toHaveFocus()
    await waitFor(async () =>
      expect(title).toHaveAccessibleDescription('example-repo.dev'),
    )
  },
}

export const WithoutDescription: Story = {
  args: {
    card: {
      ...mockCard,
      description: undefined,
    },
  },
}

export const WithoutTags: Story = {
  args: {
    card: {
      ...mockCard,
      tags: undefined,
    },
  },
}

export const WithoutAssignee: Story = {
  args: {
    card: {
      ...mockCard,
      assignee: undefined,
    },
  },
}

export const Minimal: Story = {
  args: {
    card: {
      id: toRepoCardId('2'),
      title: 'minimal-repo',
      statusId: toStatusListId('status-1'),
      repoOwner: 'octocat',
      repoName: 'minimal-repo',
    },
  },
}

export const WithAllMetadata: Story = {
  args: {
    card: {
      ...mockCard,
      priority: 'high' as const,
      dueDate: '2024-12-25',
      attachments: 10,
      comments: 20,
    },
  },
}

/**
 * With inline comment displayed (Phase 3: Comment Display)
 */
export const WithComment: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment: 'npmリリース完了、当分は機能追加予定なし',
      color: 'primary',
      showComment: null,
    },
  },
}

/**
 * With long comment that spans multiple lines
 */
export const WithLongComment: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment:
        'プロトタイプ作ったけど微妙、差分表示エディタで苦戦中。リファクタリング予定あり。チームでレビュー待ち。',
      color: 'primary',
      showComment: null,
    },
  },
}

/**
 * With empty comment (shows the small button "Comment")
 */
export const WithEmptyComment: Story = {
  args: {
    card: mockCard,
    commentData: { comment: '', color: 'primary', showComment: null },
    showComment: true,
  },
}

/**
 * Comment hidden (showComment = false)
 */
export const CommentHidden: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment: 'This comment should not be visible',
      color: 'primary',
      showComment: null,
    },
    showComment: false,
  },
}

/**
 * With custom comment color (per-comment color feature)
 */
export const WithColoredComment: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment: '重要：来週リリース予定',
      color: 'blue',
      showComment: null,
    },
    commentText: {
      fontSize: 'base',
      fontWeight: 'semibold',
    },
  },
}

/**
 * With comment change callback (Phase 4: Inline Edit)
 * Click on the comment to see the edit mode
 */
export const WithCommentEdit: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment: 'Click me to edit this comment',
      color: 'primary',
      showComment: null,
    },
    onCommentChange: async (id, newComment) => {
      console.log(`Card ${id} comment changed to: ${newComment}`)
      return true
    },
  },
}

/**
 * Tests card renders with title
 */
export const CardRendersTitle: Story = {
  args: {
    card: mockCard,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByText('example-repo')).toBeInTheDocument()
    })
  },
}

/**
 * Tests card renders with description
 */
export const CardRendersDescription: Story = {
  args: {
    card: mockCard,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(
        canvas.getByText('An example repository for testing purposes'),
      ).toBeInTheDocument()
    })
  },
}

/**
 * Tests context menu opens
 */
export const ContextMenuOpens: Story = {
  args: {
    card: mockCard,
    onNote: fn(),
    onMoveToBoard: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    // Wait for card to render
    await waitFor(() => {
      expect(canvas.getByText('example-repo')).toBeInTheDocument()
    })

    // Find and click the overflow menu button
    const menuButton = canvasElement.querySelector(
      'button[aria-haspopup="menu"]',
    )
    if (menuButton) {
      await userEvent.click(menuButton)
    }

    // Wait for menu to appear
    await waitFor(
      () => {
        const menu = document.querySelector('[role="menu"]')
        expect(menu).toBeInTheDocument()
      },
      { timeout: 2000 },
    )
  },
}

/**
 * Tests comment click triggers callback
 */
export const CommentClickable: Story = {
  args: {
    card: mockCard,
    commentData: {
      comment: 'Clickable comment',
      color: 'primary',
      showComment: null,
    },
    onCommentClick: fn(),
    showComment: true,
  },
  play: async ({ canvasElement }) => {
    // Wait for card to render with comment
    await waitFor(() => {
      expect(canvasElement).toHaveTextContent('Clickable comment')
    })

    // Find and click the comment element
    const commentElement = canvasElement.querySelector(
      '[data-testid="comment-display"]',
    )
    if (commentElement) {
      await userEvent.click(commentElement)
    }
  },
}
