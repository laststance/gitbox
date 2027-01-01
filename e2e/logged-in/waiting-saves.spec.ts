/**
 * Waiting Saves E2E Tests
 *
 * Server Actions run one after another: a save waits in the browser until the
 * one before it was answered (issue #496). Whoever leaves the page meanwhile
 * is asked first, and a page that leaves by itself, to get a new GitHub token,
 * waits for them.
 *
 * GitHub is the mock of `mocks/handlers/github.ts`. The rows of
 * `repository_portfolio` are real, and each test starts without one.
 *
 * @see src/lib/utils/open-saves.ts
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { openTestBoard } from '../helpers/board-at-rest'
import { cdpCardToColumnDragAndDrop } from '../helpers/cdp-drag'
import {
  CARD_IDS,
  createServiceRoleSupabaseClient,
  querySingle,
  querySupabase,
  resetCardPositions,
  resetUserSettings,
  STATUS_IDS,
  TEST_USER_ID,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

/** Every stage the test user has given, by GitHub's repository id. */
async function readStages(): Promise<Record<number, string>> {
  const rows = await querySupabase<{ github_repo_id: number; stage: string }>(
    'repository_portfolio',
    { user_id: TEST_USER_ID },
  )
  return Object.fromEntries(
    rows.map(({ github_repo_id, stage }) => [github_repo_id, stage]),
  )
}

async function removeStages(): Promise<void> {
  await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .throwOnError()
}

/**
 * Holds every save until the test lets them go. On the context: the worker of
 * the mock GitHub sends the requests of the page again.
 * @returns Lets the saves go, also those that are sent later.
 */
async function holdSaves(
  page: Page,
  hold: 'request' | 'response' = 'request',
): Promise<() => void> {
  const { promise: isReleased, resolve: release } =
    Promise.withResolvers<void>()
  await page.context().route('**/*', async (route) => {
    if (route.request().headers()['next-action'] === undefined) {
      return route.fallback()
    }
    if (hold === 'response') {
      const response = await route.fetch()
      await isReleased
      return route.fulfill({ response })
    }
    await isReleased
    // The page can be gone by then
    await route.continue().catch(() => undefined)
  })
  return release
}

async function cancelReload(page: Page): Promise<void> {
  const question = page.waitForEvent('dialog', { timeout: 5000 })
  await page.evaluate(() => setTimeout(() => window.location.reload()))
  const dialog = await question
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
}

/** Gives a repository a stage in the list of `/inbox`. */
async function giveStage(
  page: Page,
  repository: string,
  stage: string,
): Promise<void> {
  const select = page.getByRole('combobox', { name: `Stage of ${repository}` })
  await select.click()
  await page.getByRole('option', { name: stage, exact: true }).click()
  await expect(select).toHaveText(stage)
}

test.describe('Stages that wait to be saved', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(removeStages)
  test.afterAll(removeStages)

  test('a reload asks first, and all three are stored when the user stays', async ({
    page,
  }) => {
    // Arrange
    const release = await holdSaves(page)
    await page.goto('/inbox?view=all')
    await giveStage(page, 'laststance/nsx', 'Active')
    await giveStage(page, 'testuser/test-repo', 'Paused')
    await giveStage(page, 'testuser/private-project', 'Someday')
    await cancelReload(page)
    release()

    // Assert
    await expect
      .poll(readStages)
      .toEqual({ 1: 'Paused', 3: 'Someday', 5: 'Active' })
  })

  test('once they are stored a reload asks nothing', async ({ page }) => {
    // Arrange
    let questionCount = 0
    page.on('dialog', (dialog) => {
      questionCount += 1
      void dialog.accept()
    })
    await page.goto('/inbox?view=all')
    await giveStage(page, 'laststance/nsx', 'Active')
    await expect(page.getByText('laststance/nsx moved to Active')).toBeVisible()

    // Act
    await page.reload()

    // Assert
    await expect(
      page.getByRole('combobox', { name: 'Stage of laststance/nsx' }),
    ).toHaveText('Active')
    expect(questionCount).toBe(0)
  })

  test('a page that gets a new GitHub token waits for them, and asks nothing', async ({
    page,
  }) => {
    // Arrange
    let questionCount = 0
    page.on('dialog', (dialog) => {
      questionCount += 1
      void dialog.accept()
    })
    await page
      .context()
      .route('**/api/auth/github/refresh**', async (route) =>
        route.fulfill({ contentType: 'text/html', body: 'GitHub is asked' }),
      )
    const release = await holdSaves(page)
    await page.goto('/inbox?view=all')
    await giveStage(page, 'laststance/nsx', 'Active')
    await giveStage(page, 'testuser/test-repo', 'Paused')
    await giveStage(page, 'testuser/private-project', 'Someday')
    await useGitHubScenario(page, 'token-rejected')

    // Act
    await page.getByRole('link', { name: 'Focus Board', exact: true }).click()

    // Assert
    await expect(page.getByText('Renewing access')).toBeVisible()
    expect(await readStages()).toEqual({})

    // Act
    release()

    // Assert
    await expect(page.getByText('GitHub is asked')).toBeVisible()
    expect(await readStages()).toEqual({
      1: 'Paused',
      3: 'Someday',
      5: 'Active',
    })
    expect(questionCount).toBe(0)
  })
})

test.describe('Switches that wait to be saved', () => {
  test.beforeEach(resetUserSettings)
  test.afterEach(resetUserSettings)

  test('both switches are saved when the user stays', async ({ page }) => {
    await page.goto('/settings')
    const release = await holdSaves(page, 'response')
    for (const name of ['Favorites', 'Vigil']) {
      const toggle = page.getByRole('switch', { name, exact: true })
      await toggle.click()
      await expect(toggle).not.toBeChecked()
    }

    await cancelReload(page)
    release()

    await expect
      .poll(() => querySingle('user_settings', { user_id: TEST_USER_ID }))
      .toMatchObject({ show_favorites: false, show_vigil: false })
  })
})

test.describe('Drags that wait to be saved', () => {
  test.use({ viewport: { width: 1920, height: 900 } })
  test.beforeEach(resetCardPositions)
  test.afterEach(resetCardPositions)

  test('both cards are saved when the user stays', async ({ page }) => {
    await openTestBoard(page)
    const release = await holdSaves(page, 'response')
    const moves = [
      [CARD_IDS.card4, STATUS_IDS.productionRelease],
      [CARD_IDS.card2, STATUS_IDS.mvpRelease],
    ] as const
    for (const [card, column] of moves) {
      await cdpCardToColumnDragAndDrop(page, card, column)
      await expect(
        page
          .getByTestId('status-column-' + column)
          .getByTestId('repo-card-' + card),
      ).toBeVisible()
    }

    await cancelReload(page)
    release()

    for (const [card, column] of moves) {
      await expect
        .poll(() => querySingle('repocard', { id: card }))
        .toMatchObject({ status_id: column })
    }
  })
})
