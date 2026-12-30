/**
 * Focus After a Dialog of a Board E2E Tests (Issue #493)
 *
 * Rename Board and Delete Board are opened from the menu of a board on
 * `/boards`. Where the keyboard goes on once they are closed is measured here:
 * the DOM of the unit tests keeps the focus on elements a browser takes it from.
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  createServiceRoleSupabaseClient,
  resetBoardNames,
  TEST_USER_ID,
} from '../helpers/db-query'

/** Two boards of this spec, behind those of the seed. No other spec uses them. */
const EXTRA_BOARDS = [
  { id: '00000000-0000-4000-8000-000000000493', name: 'Extra one' },
  { id: '00000000-0000-4000-8000-000000000494', name: 'Extra two' },
]

const removeExtraBoards = async (): Promise<void> => {
  await createServiceRoleSupabaseClient()
    .from('board')
    .delete()
    .in(
      'id',
      EXTRA_BOARDS.map(({ id }) => id),
    )
}

/** Opens a dialog from the menu of a board, with the keyboard alone. */
async function openFromMenu(
  page: Page,
  menuButton: Locator,
  command: 'Rename' | 'Delete',
): Promise<Locator> {
  await menuButton.focus()
  await page.keyboard.press('Enter')
  const item = page.getByRole('menuitem', { name: command })
  await expect(item).toBeVisible()
  await item.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole(command === 'Rename' ? 'dialog' : 'alertdialog')
  await expect(dialog).toBeVisible()
  // While the menu fades out it gives the focus to its button by itself, also
  // when the dialog is closed again by then
  await expect(page.locator('[role="menu"]')).toHaveCount(0)
  return dialog
}

test.describe('The focus after a dialog of a board', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async () => {
    await removeExtraBoards()
    const { error } = await createServiceRoleSupabaseClient()
      .from('board')
      .insert(
        EXTRA_BOARDS.map((board, index) => ({
          ...board,
          user_id: TEST_USER_ID,
          position: 90 + index,
        })),
      )
    expect(error).toBeNull()
  })
  test.afterAll(async () => {
    await removeExtraBoards()
    await resetBoardNames()
  })

  // Value: protects=who uses the keyboard goes on where they were in the list; fails_when=the focus is on the page itself after Escape, Cancel or a rename; why_new=seen on 2026-12-31 (issue #493); seam=none; no_claim=what a screen reader says
  test('is on the menu of the board again, whichever way the dialog closes', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const menuButton = page
      .getByTestId(`board-card-${BOARD_IDS.testBoard}`)
      .getByRole('button', { name: /^Open menu for/ })
    await expect(menuButton).toBeAttached()

    // Act and assert: both without a change
    await openFromMenu(page, menuButton, 'Rename')
    await page.keyboard.press('Escape')
    await expect(menuButton).toBeFocused()

    const deletion = await openFromMenu(page, menuButton, 'Delete')
    await deletion.getByRole('button', { name: 'Cancel' }).press('Enter')
    await expect(menuButton).toBeFocused()

    // Act and assert: a rename
    const rename = await openFromMenu(page, menuButton, 'Rename')
    await rename.getByRole('textbox').fill('Renamed board')
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('button', { name: 'Open menu for Renamed board' }),
    ).toBeFocused()
  })

  // Value: protects=as above when the board is gone; fails_when=the focus leaves the list with the board; why_new=as above; seam=the boards are written past the app; no_claim=the last board of a user, where Create Board takes it
  test('is on the next board after a deletion, and on the one before at the end', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const link = (name: string): Locator =>
      page.getByRole('link', { name: `Open board ${name}` })
    const menuOf = (name: string): Locator =>
      page.getByRole('button', { name: `Open menu for ${name}` })
    await expect(link('Extra two')).toBeVisible()
    const names = await page
      .locator('[data-testid^="board-card-"] h2')
      .allTextContents()
    expect(names.slice(-2)).toEqual(['Extra one', 'Extra two'])

    // Act and assert
    const first = await openFromMenu(page, menuOf('Extra one'), 'Delete')
    await first.getByRole('button', { name: /^Delete board/ }).press('Enter')
    await expect(link('Extra one')).toHaveCount(0)
    await expect(link('Extra two')).toBeFocused()

    // Act and assert: nothing stands behind it
    const last = await openFromMenu(page, menuOf('Extra two'), 'Delete')
    await last.getByRole('button', { name: /^Delete board/ }).press('Enter')
    await expect(link('Extra two')).toHaveCount(0)
    await expect(link(names.at(-3) ?? '')).toBeFocused()
  })
})
