/**
 * Back shows the comments and the v1 plans as they were saved.
 *
 * The router keeps the page of a board as it was first loaded and shows that
 * page again on Back. The comments and the v1 plans start from it, so the
 * board is read again when something was changed since (issue #351). Every
 * journey stays in one document: a full reload would read the database and
 * hide the bug. `back-after-drag.spec.ts` does the same for cards.
 *
 * @see src/hooks/board/useBoardServerSync.ts
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  PROJECT_INFO_IDS,
  querySingle,
  resetProjectInfoComments,
} from '../helpers/db-query'
import {
  readV1PlanOfCard5,
  removeV1PlanOfCard5,
  saveV1PlanOfCard5,
} from '../helpers/v1-plan'

test.describe('Back after a change on a card', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async () => {
    await resetProjectInfoComments()
    await removeV1PlanOfCard5()
  })

  test.afterEach(async () => {
    await resetProjectInfoComments()
    await removeV1PlanOfCard5()
  })

  test('shows an edited comment, not the one the board was opened with', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const comment = page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByTestId('comment-display')
    await expect(comment).toContainText(
      'npmリリース完了、当分は機能追加予定なし',
    )
    await markDocument(page)

    // Act: the save has to land before Back
    await comment.click()
    await page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByTestId('comment-textarea')
      .fill('Next: write the migration guide')
    await page.keyboard.press('Enter')
    await expect
      .poll(readCommentOfCard1)
      .toBe('Next: write the migration guide')
    await leaveAndGoBack(page)

    // Assert
    await expect(comment).toHaveText('Next: write the migration guide')
    expect(await isSameDocument(page)).toBe(true)
  })

  test('keeps a cleared v1 plan off its card each time Back is pressed', async ({
    page,
  }) => {
    // Arrange
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'pnpm test passes', done: false }],
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)
    const addPlan = card.getByRole('button', { name: 'Add v1 Plan' })
    await expect(card.getByTestId('v1-block')).toBeVisible()
    await markDocument(page)

    // Act
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Clear v1 Plan' }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Clear v1 Plan' })
      .click()
    await expect(addPlan).toBeVisible()
    expect((await readV1PlanOfCard5()).v1_definition).toBeNull()
    await leaveAndGoBack(page)

    // Assert
    await expect(addPlan).toBeVisible()
    await expect(card.getByTestId('v1-block')).toHaveCount(0)

    // The board was read again by now. The router still has the first page
    await leaveAndGoBack(page)
    await expect(addPlan).toBeVisible()
    await expect(card.getByTestId('v1-block')).toHaveCount(0)
    expect(await isSameDocument(page)).toBe(true)
  })

  test('shows a hidden comment as hidden after a visit to another board', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const card1 = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const card2 = page.getByTestId(`repo-card-${CARD_IDS.card2}`)
    await expect(card1.getByTestId('comment-display')).toBeVisible()
    await markDocument(page)

    // Act
    await card1.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Hide Comment' }).click()
    await expect(card1.getByTestId('comment-display')).toBeHidden()
    await expect.poll(readShowCommentOfCard1).toBe(false)
    await page.getByRole('link', { name: 'Boards', exact: true }).click()
    await page
      .locator(`a[href="/board/${BOARD_IDS.workProjects}"]`)
      .first()
      .click()
    await expect(page).toHaveURL(`/board/${BOARD_IDS.workProjects}`)
    await expect(page.getByTestId('board-title')).toHaveText('Work Projects')
    await page.goBack()
    await expect(page).toHaveURL(/\/boards$/)
    await page.goBack()
    await expect(page).toHaveURL(`/board/${BOARD_IDS.testBoard}`)

    // Assert
    await expect(card2.getByTestId('comment-display')).toBeVisible()
    await expect(card1.getByTestId('comment-display')).toBeHidden()
    expect(await isSameDocument(page)).toBe(true)
  })
})

/** Leaves the board through a link of the app and presses Back. */
async function leaveAndGoBack(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Boards', exact: true }).click()
  await expect(page).toHaveURL(/\/boards$/)
  await page.goBack()
  await expect(page).toHaveURL(`/board/${BOARD_IDS.testBoard}`)
}

/** Leaves a mark that a reload of the page takes away. */
async function markDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as Window & { __sameDocument?: number }).__sameDocument = 1
  })
}

/** Whether the document is still the one {@link markDocument} marked. */
async function isSameDocument(page: Page): Promise<boolean> {
  return page.evaluate(
    () => (window as Window & { __sameDocument?: number }).__sameDocument === 1,
  )
}

/** The project info row of testuser/test-repo, the repository of card 1. */
async function readProjectInfoOfCard1(): Promise<{
  comment: string | null
  show_comment: boolean | null
} | null> {
  return querySingle<{ comment: string | null; show_comment: boolean | null }>(
    'projectinfo',
    { id: PROJECT_INFO_IDS.projinfo1 },
  )
}

/** The comment of card 1 as it is stored. */
async function readCommentOfCard1(): Promise<string | null | undefined> {
  return (await readProjectInfoOfCard1())?.comment
}

/** Whether card 1 shows its comment, as it is stored. */
async function readShowCommentOfCard1(): Promise<boolean | null | undefined> {
  return (await readProjectInfoOfCard1())?.show_comment
}
