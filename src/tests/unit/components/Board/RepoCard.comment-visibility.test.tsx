/**
 * Unit Tests: Hide Comment and Show Comment on a card
 *
 * The board setting Inline Comment decides for every card that has no choice
 * of its own. These tests use the real menu, the real comment and the real
 * comment state; only the Server Actions are mocked.
 *
 * @see src/components/Board/RepoCard.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { RestingRepoCard } from '@/components/Board/RepoCard'
import { useCommentState } from '@/hooks/board/useCommentState'
import {
  updateComment,
  updateCommentVisibility,
} from '@/lib/actions/project-info'
import boardSyncReducer from '@/lib/redux/slices/boardSyncSlice'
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

/** Renders the card on a board of its own store: a comment is a board save. */
function renderCardOfABoard(
  isShownByBoard: boolean,
  cardChoice: boolean | null,
): void {
  const store = configureStore({ reducer: { boardSync: boardSyncReducer } })
  render(
    <Provider store={store}>
      <CardOfABoard isShownByBoard={isShownByBoard} cardChoice={cardChoice} />
    </Provider>,
  )
}

/**
 * The comment of the card. A hidden one stays on the page, so look at whether
 * it is visible. The editor beside it holds the same text, so no query by text.
 */
const commentOfCard = (): HTMLElement => screen.getByTestId('comment-display')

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
      renderCardOfABoard(isShownByBoard, cardChoice)

      // Assert
      if (isShown) expect(commentOfCard()).toBeVisible()
      else expect(commentOfCard()).not.toBeVisible()
    },
  )

  test('Hide Comment takes the comment off the card, and Show Comment brings it back with its text', async () => {
    // Arrange
    const user = userEvent.setup()
    renderCardOfABoard(true, null)

    // Act
    await chooseFromMenu(user, 'Hide Comment')

    // Assert: hidden for this repository, on a board that shows comments
    expect(commentOfCard()).not.toBeVisible()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', false)

    // Shown again, the card follows the board: nothing of its own is stored
    await chooseFromMenu(user, 'Show Comment')
    expect(commentOfCard()).toBeVisible()
    expect(commentOfCard()).toHaveTextContent('ship it on Friday')
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', null)
    expect(updateComment).not.toHaveBeenCalled()
  })

  test('Show Comment shows the comment of one card on a board that hides comments', async () => {
    // Arrange
    const user = userEvent.setup()
    renderCardOfABoard(false, null)

    // Act
    await chooseFromMenu(user, 'Show Comment')

    // Assert
    expect(commentOfCard()).toBeVisible()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', true)

    await chooseFromMenu(user, 'Hide Comment')
    expect(commentOfCard()).not.toBeVisible()
    expect(updateCommentVisibility).toHaveBeenLastCalledWith('card-1', null)
  })

  test('a comment hidden while it is edited is saved, and comes back with the new text', async () => {
    // Arrange: the editor is open with a change in it
    const user = userEvent.setup()
    renderCardOfABoard(true, null)
    await user.click(screen.getByTestId('comment-display'))
    await user.type(screen.getByTestId('comment-textarea'), ', after lunch')

    // Act: the press on the menu button leaves the field, which saves
    await chooseFromMenu(user, 'Hide Comment')
    await chooseFromMenu(user, 'Show Comment')

    // Assert. That the click on the menu button closes the editor is in
    // e2e/logged-in/comment-inline-edit.spec.ts: here React listens on an
    // element inside the page, and the menu stops the click there
    expect(updateComment).toHaveBeenCalledWith(
      'card-1',
      'ship it on Friday, after lunch',
    )
    expect(commentOfCard()).toHaveTextContent('ship it on Friday, after lunch')
  })

  test('Hide Comment does not lose a text that is too long to be saved', async () => {
    // Arrange: 2,001 characters, one more than a comment may have
    const user = userEvent.setup()
    renderCardOfABoard(true, null)
    await user.click(screen.getByTestId('comment-display'))
    const tooLongText = 'x'.repeat(2001)
    fireEvent.change(screen.getByTestId('comment-textarea'), {
      target: { value: tooLongText },
    })

    // Act
    await chooseFromMenu(user, 'Hide Comment')
    await chooseFromMenu(user, 'Show Comment')

    // Assert
    expect(updateComment).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByTestId('comment-textarea')).toBeVisible(),
    )
    expect(screen.getByTestId('comment-textarea')).toHaveValue(tooLongText)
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
