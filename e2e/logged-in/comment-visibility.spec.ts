/**
 * Comment Visibility E2E Tests
 *
 * The board setting Inline Comment shows or hides the comment on every card.
 * Hide Comment and Show Comment in a card's menu choose it for one
 * repository, which `projectinfo.show_comment` remembers. These tests walk
 * both directions on a real board and a real database, and reload the page to
 * see what was stored.
 *
 * @see src/components/Board/RepoCard.tsx
 */

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  PROJECT_INFO_IDS,
  createServiceRoleSupabaseClient,
  querySingle,
  resetBoardSettings,
  resetProjectInfoComments,
} from '../helpers/db-query'

/** `projectinfo.show_comment` of testuser/test-repo, the repository of card 1. */
async function readShowCommentOfCard1(): Promise<boolean | null | undefined> {
  const row = await querySingle<{ show_comment: boolean | null }>(
    'projectinfo',
    { id: PROJECT_INFO_IDS.projinfo1 },
  )
  return row?.show_comment
}

test.describe('Comment of one card', () => {
  test.use({
    storageState: 'e2e/.auth/user.json',
    // A hidden comment stays on the page. And for up to 300 ms after a load
    // React keeps the streamed copy of the page in a hidden element
    // (`<div hidden id="S:1">`), beside the page it has drawn already.
    locateOnlyVisible: true,
  })

  test.beforeEach(async () => {
    await resetProjectInfoComments()
    await resetBoardSettings()
  })

  test.afterEach(async () => {
    await resetProjectInfoComments()
    await resetBoardSettings()
  })

  test('Hide Comment takes the comment off one card only, also after a reload, and Show Comment brings it back', async ({
    page,
  }) => {
    // Arrange: two cards with a comment on a board that shows comments
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card1 = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const card2 = page.getByTestId(`repo-card-${CARD_IDS.card2}`)
    await expect(card1.getByTestId('comment-display')).toBeVisible()
    await expect(card2.getByTestId('comment-display')).toBeVisible()

    // Act
    await card1.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Hide Comment' }).click()

    // Assert
    await expect(card1.getByTestId('comment-display')).toBeHidden()
    await expect(card2.getByTestId('comment-display')).toBeVisible()
    await expect.poll(readShowCommentOfCard1).toBe(false)

    await page.reload()
    await expect(card2.getByTestId('comment-display')).toBeVisible()
    await expect(card1.getByTestId('comment-display')).toBeHidden()

    // Shown again, with the text it had. The card follows the board once more
    await card1.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Show Comment' }).click()
    await expect(card1.getByTestId('comment-display')).toContainText(
      'npmリリース完了、当分は機能追加予定なし',
    )
    await expect.poll(readShowCommentOfCard1).toBeNull()

    await page.reload()
    await expect(card1.getByTestId('comment-display')).toContainText(
      'npmリリース完了、当分は機能追加予定なし',
    )
  })

  test('Show Comment shows the comment of one card on a board whose Inline Comment is off', async ({
    page,
  }) => {
    // Arrange: the board hides comments
    const { error } = await createServiceRoleSupabaseClient()
      .from('board')
      .update({ settings: { cardDisplay: { showComment: false } } })
      .eq('id', BOARD_IDS.testBoard)
    expect(error).toBeNull()
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card1 = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const card2 = page.getByTestId(`repo-card-${CARD_IDS.card2}`)
    await expect(card2.getByTestId('repo-name')).toBeVisible()
    await expect(page.getByTestId('comment-display')).toHaveCount(0)

    // Act
    await card1.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Show Comment' }).click()

    // Assert: this card only
    await expect(card1.getByTestId('comment-display')).toContainText(
      'npmリリース完了、当分は機能追加予定なし',
    )
    await expect(page.getByTestId('comment-display')).toHaveCount(1)
    await expect.poll(readShowCommentOfCard1).toBe(true)

    await page.reload()
    await expect(card1.getByTestId('comment-display')).toBeVisible()
    await expect(page.getByTestId('comment-display')).toHaveCount(1)
  })
})
