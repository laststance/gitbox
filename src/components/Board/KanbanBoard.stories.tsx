/**
 * KanbanBoard Component Stories
 *
 * The main Kanban board component that displays status columns and repository cards.
 * Handles drag-and-drop operations, board data loading, and card position updates.
 * Integrates with Redux for state management and uses @dnd-kit for drag-and-drop.
 * Supports keyboard navigation and undo functionality.
 *
 * Layout Features:
 * - 2D grid layout with responsive breakpoints (1-5 columns based on screen width)
 * - Columns can be dragged vertically (up/down) and horizontally (left/right)
 * - Uses rectSortingStrategy from @dnd-kit/sortable for full 2D movement
 * - Auto-wrap layout adapts to viewport size
 *
 * Note: This component reads data from Redux state (statusLists, repoCards).
 * In the real app, a Server Component fetches data and hydrates Redux.
 * For Storybook, we use a decorator to pre-populate Redux with mock data.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useLayoutEffect } from 'react'
import { useDispatch } from 'react-redux'
import {
  expect,
  mocked,
  screen,
  userEvent,
  waitFor,
  within,
} from 'storybook/test'

import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'
import type { StatusListDomain, RepoCardForRedux } from '@/lib/models/domain'
import { setStatusLists, setRepoCards } from '@/lib/redux/slices/boardSlice'
import { toBoardId, toRepoCardId, toStatusListId } from '@/lib/types/brands'

import { mockStatusLists, mockRepoCards } from '../../../mocks/handlers/data'

import { KanbanBoard } from './KanbanBoard'

/**
 * Transform mock database data to domain models for Redux
 */
const transformedStatusLists: StatusListDomain[] = mockStatusLists.map((s) => ({
  id: toStatusListId(s.id),
  title: s.name,
  color: s.color,
  gridRow: s.grid_row,
  gridCol: s.grid_col,
  boardId: toBoardId(s.board_id),
  createdAt: s.created_at,
  updatedAt: s.updated_at,
}))

const transformedRepoCards: RepoCardForRedux[] = mockRepoCards.map((c) => ({
  id: toRepoCardId(c.id),
  title: c.repo_name,
  description: c.meta?.description,
  statusId: toStatusListId(c.status_id),
  boardId: toBoardId(c.board_id),
  repoOwner: c.repo_owner,
  repoName: c.repo_name,
  order: c.order,
  meta: c.meta,
  createdAt: c.created_at,
  updatedAt: c.updated_at,
}))

/**
 * Decorator component that hydrates Redux with mock board data
 * This simulates what the Server Component does in the real app
 */
function ReduxHydrator({
  children,
}: {
  children: React.ReactNode
}): React.ReactNode {
  const dispatch = useDispatch()

  useLayoutEffect(() => {
    // Hydrate Redux with mock board data
    dispatch(setStatusLists(transformedStatusLists))
    dispatch(setRepoCards(transformedRepoCards))
  }, [dispatch])

  return children
}

const meta = {
  title: 'Board/KanbanBoard',
  component: KanbanBoard,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <ReduxHydrator>
        <Story />
      </ReduxHydrator>
    ),
  ],
} satisfies Meta<typeof KanbanBoard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    boardId: toBoardId('board-1'),
    onNote: (id) => console.log('Edit project info:', id),
    onEditStatus: (status) => console.log('Edit status:', status),
    onDeleteStatus: (id) => console.log('Delete status:', id),
    onAddCard: (id) => console.log('Add card to status:', id),
  },
}

export const WithCallbacks: Story = {
  args: {
    boardId: toBoardId('board-1'),
    onNote: (id) => {
      console.log('Opening project info modal for:', id)
    },
    onEditStatus: (status) => {
      console.log('Editing status column:', status.title)
    },
    onDeleteStatus: (id) => {
      console.log('Deleting status column:', id)
    },
    onAddCard: (id) => {
      console.log('Adding card to status:', id)
    },
  },
}

/**
 * Tests that the board renders with loading skeleton initially
 */
export const LoadingState: Story = {
  args: {
    boardId: toBoardId('board-1'),
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    // Board renders immediately (skeleton or content)
    // Wait for the component to mount
    await waitFor(
      () => {
        // Check for skeleton or actual columns
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board with card display settings
 */
export const WithCardDisplaySettings: Story = {
  args: {
    boardId: toBoardId('board-1'),
    cardDisplaySettings: {
      showGitHubDescription: true,
      showComment: true,
      commentText: {
        fontSize: 'base',
        fontWeight: 'normal',
      },
    },
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    // Wait for the component to render
    await waitFor(
      () => {
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board with initial comments
 */
export const WithInitialComments: Story = {
  args: {
    boardId: toBoardId('board-1'),
    initialComments: {
      'card-1': {
        comment: 'Test comment',
        color: 'primary',
        showComment: null,
      },
      'card-2': {
        comment: 'Another comment',
        color: 'neutral',
        showComment: null,
      },
    },
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    // Wait for the component to render
    await waitFor(
      () => {
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board with comment text settings
 */
export const WithCommentTextSettings: Story = {
  args: {
    boardId: toBoardId('board-1'),
    cardDisplaySettings: {
      showGitHubDescription: true,
      showComment: true,
      commentText: {
        fontSize: 'base',
        fontWeight: 'semibold',
      },
    },
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board renders DnD context
 */
export const DndContextActive: Story = {
  args: {
    boardId: toBoardId('board-1'),
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        // The KanbanBoard wraps content in DndContext
        // which provides drag-and-drop capabilities
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board with showComment settings via cardDisplaySettings
 */
export const WithShowComment: Story = {
  args: {
    boardId: toBoardId('board-1'),
    cardDisplaySettings: {
      showGitHubDescription: true,
      showComment: true,
      commentText: { fontSize: 'sm', fontWeight: 'normal' },
    },
    initialComments: {
      'card-1': {
        comment: 'Visible comment',
        color: 'primary',
        showComment: null,
      },
    },
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * Tests board without showComment (comments hidden)
 */
export const WithoutShowComment: Story = {
  args: {
    boardId: toBoardId('board-1'),
    cardDisplaySettings: {
      showGitHubDescription: true,
      showComment: false,
      commentText: { fontSize: 'sm', fontWeight: 'normal' },
    },
    initialComments: {
      'card-1': {
        comment: 'Hidden comment',
        color: 'primary',
        showComment: null,
      },
    },
    onNote: () => {},
    onEditStatus: () => {},
    onDeleteStatus: () => {},
    onAddCard: () => {},
  },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        const element = canvasElement.querySelector('[class*="grid"]')
        expect(element).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  },
}

/**
 * A board of two repositories with a comment each, on its own board id, so it
 * draws these cards and not the ones the decorator put into the store.
 */
function twoCommentedCards(isShownByBoard: boolean): Pick<Story, 'args'> {
  const boardId = toBoardId('board-comments')
  const statusId = toStatusListId('column-comments')
  return {
    args: {
      boardId,
      cardDisplaySettings: {
        showGitHubDescription: true,
        showComment: isShownByBoard,
        commentText: { fontSize: 'sm', fontWeight: 'normal' },
      },
      initialStatusLists: [
        {
          id: statusId,
          title: 'Next',
          color: '#6B7280',
          gridRow: 0,
          gridCol: 0,
          boardId,
          createdAt: '2026-12-22T00:00:00Z',
          updatedAt: '2026-12-22T00:00:00Z',
        },
      ],
      initialRepoCards: ['gitbox', 'corelive'].map((repoName, order) => ({
        id: toRepoCardId(`card-${repoName}`),
        title: `laststance/${repoName}`,
        statusId,
        boardId,
        repoOwner: 'laststance',
        repoName,
        order,
        meta: {},
        createdAt: '2026-12-22T00:00:00Z',
        updatedAt: '2026-12-22T00:00:00Z',
      })),
      initialComments: {
        'card-gitbox': {
          comment: 'Release on Friday',
          color: 'blue',
          showComment: null,
        },
        'card-corelive': {
          comment: 'Waiting for review',
          color: 'primary',
          showComment: null,
        },
      },
    },
  }
}

/**
 * Opens the menu of one card and chooses an item of it. The menu button is
 * looked up each time: the board draws its cards anew once it has mounted.
 */
async function chooseFromCardMenu(
  canvas: ReturnType<typeof within>,
  repository: string,
  item: 'Hide Comment' | 'Show Comment',
): Promise<void> {
  await userEvent.click(
    await canvas.findByRole('button', { name: `Open menu for ${repository}` }),
  )
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

/** The text of the comment a card shows, `null` while it is hidden. */
function shownCommentText(
  canvas: ReturnType<typeof within>,
  repoName: 'gitbox' | 'corelive',
): string | null {
  const card = canvas.getByTestId(`repo-card-card-${repoName}`)
  const comment = within(card).queryByTestId('comment-text')
  return comment?.checkVisibility() ? comment.textContent : null
}

/** Hide Comment takes the comment off one card and leaves the other. */
export const HidingTheCommentOfOneCard: Story = {
  ...twoCommentedCards(true),
  play: async ({ canvas }) => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: true,
      data: undefined,
    })

    // Act
    await chooseFromCardMenu(canvas, 'laststance/gitbox', 'Hide Comment')

    // Assert
    await waitFor(async () =>
      expect(shownCommentText(canvas, 'gitbox')).toBeNull(),
    )
    await expect(shownCommentText(canvas, 'corelive')).toBe(
      'Waiting for review',
    )

    await chooseFromCardMenu(canvas, 'laststance/gitbox', 'Show Comment')
    await waitFor(async () =>
      expect(shownCommentText(canvas, 'gitbox')).toBe('Release on Friday'),
    )
  },
}

/** A board whose Inline Comment is off can still show one card's comment. */
export const ShowingOneCommentOnABoardThatHidesThem: Story = {
  ...twoCommentedCards(false),
  play: async ({ canvas }) => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: true,
      data: undefined,
    })
    await canvas.findByRole('button', {
      name: 'Open menu for laststance/gitbox',
    })
    await expect(shownCommentText(canvas, 'gitbox')).toBeNull()

    // Act
    await chooseFromCardMenu(canvas, 'laststance/gitbox', 'Show Comment')

    // Assert: this card only
    await waitFor(async () =>
      expect(shownCommentText(canvas, 'gitbox')).toBe('Release on Friday'),
    )
    await expect(shownCommentText(canvas, 'corelive')).toBeNull()
  },
}
