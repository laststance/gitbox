import type { Page } from '@playwright/test'

/**
 * Opens Board Settings of the board on screen, the way a user does: from the
 * menu "Board options" at the end of the board's header.
 *
 * Exists because a dozen specs need the dialog and none of them is about the
 * way to it. Called once the board page is open.
 *
 * @param page - A page that shows a board.
 * @example
 * await page.goto(`/board/${BOARD_IDS.testBoard}`)
 * await openBoardSettings(page)
 * await expect(page.getByRole('dialog')).toBeVisible()
 */
export async function openBoardSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Board options' }).click()
  await page.getByRole('menuitem', { name: 'Board Settings' }).click()
}
