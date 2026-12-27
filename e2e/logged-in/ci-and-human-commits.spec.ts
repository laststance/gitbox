/**
 * CI and Last Human Commit E2E Tests
 *
 * What Repository Inbox, Focus Board and Project Cockpit show about the
 * default branch of a repository, in a browser: failing CI, a push that only a
 * bot made, no CI at all, and an answer of GitHub that is late, partial or
 * missing. The rest of a page has to stand without it.
 *
 * GitHub is the mock of `mocks/handlers/github.ts` with the scenarios `ci-…`.
 * Nothing is open about `testuser/private-project` and `octocat/hello-world`
 * but their CI, so a view that lists them does it for that reason.
 *
 * @see src/lib/github/default-branches.ts
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  createServiceRoleSupabaseClient,
  resetRepoCards,
  TEST_USER_ID,
  WORK_PROJECTS_STATUS_IDS,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

/** GitHub's id of `testuser/private-project`, which is on no board. */
const PRIVATE_PROJECT_ID = 3

/** A phone held upright. */
const PHONE_VIEWPORT = { width: 375, height: 812 }

const database = createServiceRoleSupabaseClient()

/** Runs a write of a test and says what the database refused. */
async function store(
  write: PromiseLike<{ error: { message: string } | null }>,
): Promise<void> {
  const { error } = await write
  if (error) throw new Error(`The test data was refused: ${error.message}`)
}

/** No stage, and the cards of the seed: other specs count on both. */
async function resetData(): Promise<void> {
  await store(
    database.from('repository_portfolio').delete().eq('user_id', TEST_USER_ID),
  )
  await resetRepoCards()
}

/** Puts `testuser/private-project` into `Now` of Focus Board. */
async function workOnPrivateProject(): Promise<void> {
  await store(
    database.from('repository_portfolio').insert({
      user_id: TEST_USER_ID,
      github_repo_id: PRIVATE_PROJECT_ID,
      stage: 'Active',
      next_action: 'Repair the build',
    }),
  )
}

/** Puts `octocat/hello-world` on a board, as an AI agent can. */
async function addHelloWorldToBoard(): Promise<void> {
  await store(
    database.from('repocard').insert({
      board_id: BOARD_IDS.workProjects,
      status_id: WORK_PROJECTS_STATUS_IDS.backlog,
      repo_owner: 'octocat',
      repo_name: 'hello-world',
      github_repo_id: 6,
    }),
  )
}

/** A row or a card, by the name of its repository. */
const entryOf = (page: Page, repository: string): Locator =>
  page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: repository }) })

const detailsOf = (page: Page, repository: string): Locator =>
  page.getByRole('dialog', { name: repository, exact: true })

/** How much of the page lies outside its visible width, in pixels. */
const readSidewaysScroll = async (page: Page): Promise<number> =>
  page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)

test.describe('CI and the last human commit', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetData)
  test.afterAll(resetData)

  test.describe('on Repository Inbox', () => {
    test('failing CI alone brings a repository into Needs attention, and the row says that a bot made the last push', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-failing')

      // Act
      await page.goto('/inbox?view=needs-attention')

      // Assert
      const row = entryOf(page, 'testuser/private-project')
      await expect(row.getByText('CI failing')).toBeVisible()
      await expect(row.getByText('Pushed 10d ago')).toBeVisible()
      await expect(row.getByText('Human commit 8mo ago')).toBeVisible()
      await expect(row.getByText('Review')).toBeVisible()
      await expect(row.getByText('0 issues · 0 PRs')).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Needs attention 5' }),
      ).toBeVisible()
      // CI passes there, which no row says, and bots made its last ten commits
      const nsx = entryOf(page, 'laststance/nsx')
      await expect(
        nsx.getByText('No human commit in the last 10'),
      ).toBeVisible()
      await expect(nsx.getByText(/^CI/)).toHaveCount(0)
    })

    test('the details give failing CI as a reason, and name CI that passes', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-failing')
      await page.goto('/inbox')

      // Act and assert
      await page
        .getByRole('button', { name: 'Details of testuser/private-project' })
        .click()
      const failing = detailsOf(page, 'testuser/private-project')
      await expect(
        failing.getByRole('listitem').filter({ hasText: 'CI failing' }),
      ).toBeVisible()
      await expect(failing.getByText('Human commit 8mo ago')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(failing).toBeHidden()
      await page
        .getByRole('button', { name: 'Details of laststance/nsx' })
        .click()
      await expect(
        detailsOf(page, 'laststance/nsx').getByText('CI passing'),
      ).toBeVisible()
    })

    test('without CI no row speaks of it, the repository is Clear, and the details say "No CI"', async ({
      page,
    }) => {
      // Act
      await page.goto('/inbox')
      const row = entryOf(page, 'testuser/private-project')
      await expect(row.getByText('Clear')).toBeVisible()

      // Assert
      await expect(
        page.getByRole('button', { name: 'Needs attention 4' }),
      ).toBeVisible()
      await expect(page.getByText(/CI|[Hh]uman commit/)).toHaveCount(0)
      await page
        .getByRole('button', { name: 'Details of testuser/private-project' })
        .click()
      const details = detailsOf(page, 'testuser/private-project')
      await expect(details.getByText('No CI')).toBeVisible()
      await expect(details.getByText('Human commit 10d ago')).toBeVisible()
    })

    test('the counts are there while CI is on its way, and Needs attention waits for it', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-held')

      // Act
      await page.goto('/inbox', { waitUntil: 'commit' })

      // Assert
      await expect(page.getByText('3 issues · 1 PR')).toBeVisible()
      await expect(
        page.getByRole('button', {
          name: /^Needs attention.*Loading counts…$/,
        }),
      ).toBeVisible()
      await page.getByRole('combobox', { name: 'Filter' }).click()
      await page.getByRole('option', { name: 'Open PRs', exact: true }).click()
      await expect(
        page.getByRole('heading', { level: 2, name: '/' }),
      ).toHaveText(['laststance/nsx', 'testuser/test-repo'])
    })

    test('an error about CI leaves the list, the counts and Needs attention in place, and offers to reload', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-unanswered')

      // Act
      await page.goto('/inbox')

      // Assert
      await expect(
        page.getByText(
          'CI and last human commit unavailable for 5 repositories.',
        ),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Reload page' }),
      ).toBeVisible()
      await expect(page.getByText('3 issues · 1 PR')).toBeVisible()
      await expect(page.getByText(/Counts unavailable/)).toHaveCount(0)
      await expect(
        entryOf(page, 'testuser/private-project').getByText('Unknown'),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Needs attention 4' }).click()
      await expect(entryOf(page, 'laststance/nsx')).toBeVisible()
    })

    test('one repository whose checks the token may not read says so, and the others keep their state', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-refused')
      await page.goto('/inbox?view=all')

      // Act
      const refused = entryOf(page, 'testuser/private-project')
      await expect(refused.getByText('Unknown')).toBeVisible()
      await page
        .getByRole('button', { name: 'Details of testuser/private-project' })
        .click()

      // Assert
      const details = detailsOf(page, 'testuser/private-project')
      await expect(details.getByText('CI unavailable')).toBeVisible()
      await expect(details.getByText('Human commit 10d ago')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(
        entryOf(page, 'laststance/nsx').getByText('Review'),
      ).toBeVisible()
      // A reload would not change what the token may read
      await expect(
        page.getByRole('button', { name: 'Reload page' }),
      ).toHaveCount(0)
    })

    for (const width of [375, 1280]) {
      test(`the longest text stays in its place at ${width}px`, async ({
        page,
      }) => {
        // Arrange
        await page.setViewportSize({ width, height: 812 })
        await useGitHubScenario(page, 'ci-failing')
        await page.goto('/inbox?view=all')
        const row = entryOf(page, 'laststance/nsx')

        // Act
        const commit = await row
          .getByText('No human commit in the last 10')
          .boundingBox()
        const health = await row.getByText('Review').boundingBox()

        // Assert: beside or above it, never over it
        expect(await readSidewaysScroll(page)).toBe(0)
        expect(
          commit!.x + commit!.width <= health!.x ||
            commit!.y + commit!.height <= health!.y ||
            health!.y + health!.height <= commit!.y,
        ).toBe(true)
      })
    }
  })

  test.describe('on Focus Board', () => {
    test('a card in Now says that CI fails and how old the last human commit is', async ({
      page,
    }) => {
      // Arrange: nothing but CI is open about it
      await workOnPrivateProject()
      await useGitHubScenario(page, 'ci-failing')

      // Act
      await page.goto('/focus')

      // Assert
      const now = page.getByRole('region', { name: 'Now', exact: true })
      const card = now.getByRole('listitem')
      await expect(card.getByText('CI failing')).toBeVisible()
      await expect(card.getByText('Review')).toBeVisible()
      await expect(card.getByText('Human commit 8mo ago')).toBeVisible()
    })

    test('an error about CI leaves every card, which still moves, and offers to reload', async ({
      page,
    }) => {
      // Arrange
      await workOnPrivateProject()
      await useGitHubScenario(page, 'ci-unanswered')
      await page.goto('/focus')
      await expect(
        page.getByText(
          'CI and last human commit unavailable for 5 repositories.',
        ),
      ).toBeVisible()

      // Act
      await page
        .getByRole('button', { name: 'Start testuser/test-repo' })
        .click()

      // Assert
      await expect(
        page.getByText('testuser/test-repo moved to Active'),
      ).toBeVisible()
      await expect(
        page
          .getByRole('region', { name: 'Now', exact: true })
          .getByRole('heading', { level: 3 }),
      ).toHaveCount(2)
    })

    test('Compare sets CI and the last human commit side by side', async ({
      page,
    }) => {
      // Arrange
      await workOnPrivateProject()
      await useGitHubScenario(page, 'ci-failing')
      await page.goto('/focus')
      await expect(page.getByText('CI failing')).toBeVisible()

      // Act
      for (const name of ['testuser/private-project', 'laststance/nsx']) {
        await page.getByRole('checkbox', { name: `Compare ${name}` }).click()
      }
      await page.getByRole('button', { name: 'Compare', exact: true }).click()

      // Assert
      const table = page.getByRole('dialog').getByRole('table')
      await expect(
        table.getByRole('row', { name: 'CI failing CI passing' }),
      ).toBeVisible()
      await expect(
        table.getByRole('row', {
          name: 'Human commit 8mo ago No human commit in the last 10',
        }),
      ).toBeVisible()
    })
  })

  test.describe('on Project Cockpit', () => {
    test.beforeEach(addHelloWorldToBoard)

    test('failing CI alone brings a card into Needs attention, and says when no person is among the last ten commits', async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'ci-failing')

      // Act
      await page.goto('/cockpit?view=needs-attention')

      // Assert
      const card = entryOf(page, 'octocat/hello-world')
      await expect(card.getByText('CI failing')).toBeVisible()
      await expect(card.getByText('0 issues · 0 PRs')).toBeVisible()
      await expect(card.getByText('Pushed 30d ago')).toBeVisible()
      await expect(
        card.getByText('No human commit in the last 10'),
      ).toBeVisible()
    })

    test('without CI the card is quiet, and with an error it stays and the page offers to reload', async ({
      page,
    }) => {
      // Act and assert: no CI
      await page.goto('/cockpit?view=all')
      const card = entryOf(page, 'octocat/hello-world')
      await expect(card.getByText('Clear')).toBeVisible()
      await expect(page.getByText(/CI|[Hh]uman commit/)).toHaveCount(0)

      // Act and assert: no answer
      await useGitHubScenario(page, 'ci-unanswered')
      await page.reload()
      await expect(
        page.getByText(
          'CI and last human commit unavailable for 5 repositories.',
        ),
      ).toBeVisible()
      await expect(card.getByText('Unknown')).toBeVisible()
      await expect(card.getByText('0 issues · 0 PRs')).toBeVisible()
    })

    test('nothing sticks out of the page on a phone', async ({ page }) => {
      // Arrange
      await page.setViewportSize(PHONE_VIEWPORT)
      await useGitHubScenario(page, 'ci-failing')
      await page.goto('/cockpit?view=all')
      const badge = entryOf(page, 'octocat/hello-world').getByText('CI failing')
      await expect(badge).toBeVisible()

      // Act
      const box = await badge.boundingBox()

      // Assert
      expect(await readSidewaysScroll(page)).toBe(0)
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(375)
    })
  })
})
