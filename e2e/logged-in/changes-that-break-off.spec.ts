/**
 * Changes Whose Request Breaks Off E2E Tests (Issues #490, #491)
 *
 * The connection is lost at the moment a change is sent. What an action throws
 * in a transition reached `error.tsx`, which only a browser with the routes of
 * the app shows: the boards were gone with one press on a star. Each kind of
 * change is in `changes-that-break-off.test.tsx`; the order of the boards is
 * in `board-dnd.spec.ts`.
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { BOARD_IDS, querySingle, resetBoardNames } from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

/** Breaks off every Server Action from now on. The service worker sends them. */
async function loseTheConnection(page: Page): Promise<void> {
  await page
    .context()
    .route('**/*', async (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    )
}

test.describe('A change whose request breaks off', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(resetBoardNames)
  test.afterAll(resetBoardNames)

  // Value: protects=a lost connection costs one change of a board and not the list, and what was typed can be sent again; fails_when=the list gives way to "Failed to load boards", or the typed name is gone; why_new=seen on 2026-12-31 (issue #490); seam=the requests are broken off in the browser; no_claim=a change that was stored and whose answer was lost
  test('leaves the list of boards on the page, and a typed name in its field', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const card = page.getByTestId(`board-card-${BOARD_IDS.workProjects}`)
    const star = card.getByRole('button', { name: /favorites$/ })
    await card.hover()
    const nameOfStar = await star.getAttribute('aria-label')
    await loseTheConnection(page)

    // Act and assert: the star
    await star.click()
    await expect(page.getByText('Failed to update favorite')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Reload page' }),
    ).toBeVisible()
    await expect(star).toHaveAttribute('aria-label', nameOfStar ?? '')

    // Act and assert: Rename
    await card.getByRole('button', { name: /^Open menu/ }).click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    const field = page.getByRole('dialog').getByRole('textbox')
    await field.fill('Home projects')
    await field.press('Enter')
    await expect(page.getByText('Failed to rename board')).toBeVisible()
    await expect(field).toHaveValue('Home projects')

    // Act and assert: once the connection is back
    await page.context().unrouteAll()
    await field.press('Enter')
    await expect(card).toContainText('Home projects')
    await expect
      .poll(async () =>
        querySingle<{ name: string }>('board', { id: BOARD_IDS.workProjects }),
      )
      .toMatchObject({ name: 'Home projects' })
  })

  // Value: protects=as above for a board, whose cards and drafts are on the page; fails_when=the board gives way to "Failed to load board"; why_new=as above; seam=as above; no_claim=the other changes of the dialog, which the unit test has
  test('leaves the board on the page when its settings are not saved', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await openBoardSettings(page)
    const dialog = page.getByRole('dialog', { name: 'Board Settings' })
    await dialog.getByRole('tab', { name: 'Cards' }).click()
    await dialog.getByRole('button', { name: 'Large' }).click()
    await loseTheConnection(page)

    // Act
    await dialog.getByRole('button', { name: 'Save Settings' }).click()

    // Assert
    await expect(page.getByText('Failed to update settings')).toBeVisible()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByTestId('board-title')).toBeVisible()
  })

  // Value: protects=who leaves a shared computer knows that they are still signed in; fails_when=Sign Out fails without a word, as it did; why_new=issue #491; seam=as above; no_claim=a refusal of Supabase Auth
  test('Sign Out says that it failed', async ({ page }) => {
    // Arrange
    await page.goto('/boards')
    await expect(
      page.getByTestId(`board-card-${BOARD_IDS.workProjects}`),
    ).toBeVisible()
    await loseTheConnection(page)

    // Act
    await page.getByRole('button', { name: 'Sign Out' }).click()

    // Assert
    await expect(page.getByText('Failed to sign out')).toBeVisible()
    await expect(page).toHaveURL(/\/boards$/)
  })
})
