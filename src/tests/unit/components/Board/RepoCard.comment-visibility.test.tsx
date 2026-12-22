/**
 * Unit Tests: Hide Comment and Show Comment on a card
 *
 * The board setting Inline Comment decides for every card that has no choice
 * of its own. These tests use the real menu, the real comment and the real
 * comment state; only the Server Actions are mocked.
 *
 * @see src/components/Board/RepoCard.tsx
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { RestingRepoCard } from '@/components/Board/RepoCard'
import { useCommentState } from '@/hooks/board/useCommentState'
import {
  updateComment,
  updateCommentVisibility,
} from '@/lib/actions/project-info'
import { toRepoCardId, toStatusListId } from '@/lib/types/brands'

vi.mock('@/lib/actions/project-info', () => ({
  updateComment: vi.fn(async () => ({ success: true })),
  updateCommentColor: vi.fn(async () => ({ success: true })),
  deleteComment: vi.fn(async () => ({ success: true })),
  updateCommentVisibility: vi.fn(async () => ({ success: true })),
}))

const CARD = {
  id: toRepoCardId('card-1'),
  title: 'laststance/gitbox',
  statusId: toStatusListId('column-1'),
  repoOwner: 'laststance',
  repoName: 'gitbox',
}

/** The card with the comment state a board gives it. */
const CardOfABoard = memo(function CardOfABoard({
  isShownByBoard,
  cardChoice,
}: {
  isShownByBoard: boolean
  cardChoice: boolean | null
}) {
  const [initialComments] = useState(() => ({
    'card-1': {
      comment: 'ship it on Friday',
      color: 'blue' as const,
      showComment: cardChoice,
    },
  }))
  const { comments, handleCommentChange, handleCommentVisibilityChange } =
    useCommentState({ initialComments })
  return (
    <RestingRepoCard
      card={CARD}
      commentData={comments['card-1']}
      showComment={isShownByBoard}
      onCommentChange={handleCommentChange}
      onCommentVisibilityChange={handleCommentVisibilityChange}
    />
  )
})

/**
 * The comment as the card shows it, `null` when the card has no comment
 * section. The editor beside it holds the same text, so no query by text.
 */
const shownComment = (): HTMLElement | null =>
  screen.queryByTestId('comment-display')

/** Opens the menu of the card and chooses an item of it. */
async function chooseFromMenu(
  user: ReturnType<typeof userEvent.setup>,
  item: 'Hide Comment' | 'Show Comment',
): Promise<void> {
  await user.click(
    screen.getByRole('button', { name: 'Open menu for laststance/gitbox' }),
  )
  await user.click(await screen.findByRole('menuitem', { name: item }))
}

describe('the comment of one card', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test.each([
    { board: 'shows', isShownByBoard: true, cardChoice: null, isShown: true },
    { board: 'shows', isShownByBoard: true, cardChoice: false, isShown: false },
    { board: 'shows', isShownByBoard: true, cardChoice: true, isShown: true },
    { board: 'hides', isShownByBoard: false, cardChoice: null, isShown: false },
    { board: 'hides', isShownByBoard: false, cardChoice: true, isShown: true },
    {
      board: 'hides',
      isShownByBoard: false,
      cardChoice: false,
      isShown: false,
    },
  ])(
    'on a board that $board comments, a card that chose $cardChoice shows it: $isShown',
    ({ isShownByBoard, cardChoice, isShown }) => {
      // Act
      render(
        <CardOfABoard
          isShownByBoard={isShownByBoard}
          cardChoice={cardChoice}
        />,
      )

      // Assert
      expect(shownComment() !== null).toBe(isShown)
    },
  )

  test('Hide Comment takes the comment off the card, and Show Comment brings it back with its text', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CardOfABoard isShownByBoard cardChoice={null} />)

    // Act
    await chooseFromMenu(user, 'Hide Comment')

    // Assert: hidden for this repository, on a board that shows comments
    expect(shownComment()).not.toBeInTheDocument()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', false)

    // Shown again, the card follows the board: nothing of its own is stored
    await chooseFromMenu(user, 'Show Comment')
    expect(shownComment()).toBeVisible()
    expect(shownComment()).toHaveTextContent('ship it on Friday')
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', null)
    expect(updateComment).not.toHaveBeenCalled()
  })

  test('Show Comment shows the comment of one card on a board that hides comments', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CardOfABoard isShownByBoard={false} cardChoice={null} />)

    // Act
    await chooseFromMenu(user, 'Show Comment')

    // Assert
    expect(shownComment()).toBeVisible()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', true)

    await chooseFromMenu(user, 'Hide Comment')
    expect(shownComment()).not.toBeInTheDocument()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', null)
  })

  test('a comment hidden while it is edited keeps the typed text and does not come back in the editor', async () => {
    // Arrange: the editor is open with a change in it
    const user = userEvent.setup()
    render(<CardOfABoard isShownByBoard cardChoice={null} />)
    await user.click(screen.getByTestId('comment-display'))
    await user.type(screen.getByTestId('comment-textarea'), ', after lunch')

    // Act: the press on the menu button leaves the editor, which saves
    await chooseFromMenu(user, 'Hide Comment')
    await chooseFromMenu(user, 'Show Comment')

    // Assert
    expect(updateComment).toHaveBeenCalledWith(
      'card-1',
      'ship it on Friday, after lunch',
    )
    await waitFor(() => expect(shownComment()).toBeVisible())
    expect(shownComment()).toHaveTextContent('ship it on Friday, after lunch')
    expect(screen.getByTestId('comment-textarea')).not.toBeVisible()
  })

  test('a card nothing can save the choice of has no menu item for its comment', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<RestingRepoCard card={CARD} />)

    // Act
    await user.click(
      screen.getByRole('button', { name: 'Open menu for laststance/gitbox' }),
    )

    // Assert: the menu is open
    expect(
      await screen.findByRole('menuitem', { name: 'Open on GitHub' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('menuitem', { name: /Comment$/ }),
    ).not.toBeInTheDocument()
  })
})
