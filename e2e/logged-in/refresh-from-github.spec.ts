/**
 * Refresh From GitHub With an Expired Sign-In E2E Tests
 *
 * GitHub can refuse a token while its cookie and the session of GitBox still
 * stand (issue #452). A refresh then says that the sign-in with GitHub has
 * expired and leads back in, for the board and for one card. What a refresh
 * that works brings is card-title-link.spec.ts.
 *
 * The sign-in itself goes to GitHub, so the route that starts it is answered
 * by the test: what counts here is that the button leads to it, with the way
 * back to this board.
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { openTestBoard } from '../helpers/board-at-rest'
import { CARD_IDS, resetRepoCards } from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

/**
 * Presses "Sign in again" and tells where it leads.
 * @param page - The board, with the toast on it.
 * @returns Path and query of the address that was opened.
 */
async function followSignInAgain(page: Page): Promise<string> {
  await page
    .context()
    .route('**/api/auth/github/refresh**', async (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Sign in with GitHub' }),
    )
  await page.getByRole('button', { name: 'Sign in again' }).click()
  await expect(page.getByText('Sign in with GitHub')).toBeVisible()
  const { pathname, search } = new URL(page.url())
  return `${pathname}${search}`
}

test.describe('Refresh from GitHub with an expired sign-in', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async ({ page }) => {
    await resetRepoCards()
    await useGitHubScenario(page, 'token-rejected')
    await openTestBoard(page)
  })

  test('the refresh of a board says that the sign-in has expired and leads back to the board', async ({
    page,
  }) => {
    // Arrange
    const boardPath = new URL(page.url()).pathname

    // Act
    await page.getByRole('button', { name: 'Board options' }).click()
    await page.getByRole('menuitem', { name: 'Refresh from GitHub' }).click()

    // Assert
    await expect(
      page.getByText('Your GitHub sign-in has expired'),
    ).toBeVisible()
    await expect(
      page.getByText(
        'Sign in again, then choose Refresh from GitHub once more.',
      ),
    ).toBeVisible()
    expect(await followSignInAgain(page)).toBe(
      `/api/auth/github/refresh?next=${encodeURIComponent(boardPath)}`,
    )
  })

  test('the refresh of one card says it too, and the notice that it is refreshing leaves', async ({
    page,
  }) => {
    // Arrange
    const boardPath = new URL(page.url()).pathname

    // Act
    await page.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Refresh from GitHub' }).click()

    // Assert
    await expect(
      page.getByText('Your GitHub sign-in has expired'),
    ).toBeVisible()
    await expect(page.getByText('Refreshing from GitHub…')).toHaveCount(0)
    expect(await followSignInAgain(page)).toBe(
      `/api/auth/github/refresh?next=${encodeURIComponent(boardPath)}`,
    )
  })
})
