/**
 * Vigil E2E Tests (Issue #455)
 *
 * The page `/vigil` in a browser: which repositories need a look and why, a new
 * stage that takes one out of its lane, the keys, and what the page claims when
 * GitHub left an answer out.
 *
 * GitHub is the mock of `mocks/handlers/github.ts` with the scenarios
 * `vigil-lanes` and `vigil-unanswered`. How the real one answers is not shown
 * here.
 *
 * @see src/lib/portfolio/vigil.ts
 * @see src/lib/github/vigil-facts.ts
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  createServiceRoleSupabaseClient,
  TEST_USER_ID,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

const database = createServiceRoleSupabaseClient()

/** No repository has a stage: other specs count on it. */
async function resetStages(): Promise<void> {
  const { error } = await database
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`The test data was refused: ${error.message}`)
}

/** A lane by its title, whatever its number is. */
const laneOf = (page: Page, title: string): Locator =>
  page.getByRole('region', { name: new RegExp(`^${title} \\d+$`) })

/** The names of the rows, in the order of the page. */
const namesIn = (lane: Locator): Locator =>
  lane.getByRole('heading', { level: 3 })

const detailsButtonOf = (page: Page, repository: string): Locator =>
  page.getByRole('button', { name: `Details of testuser/${repository}` })

/** Found also under a dialog, which hides the page from a screen reader. */
const quietButtonOf = (page: Page): Locator =>
  page.getByRole('button', {
    name: /quiet, nothing to triage$/,
    includeHidden: true,
  })

test.describe('Vigil', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetStages)
  test.afterAll(resetStages)

  // Value: protects=the way of the owner: from the sidebar to the reason, to a decision, and the list follows; fails_when=a lane, a reason or the details are wrong, a new stage leaves the row, or the focus is lost with it; why_new=new page; seam=the mock GitHub; no_claim=what GitHub really answers
  test('leads from the sidebar to each repository that needs a look, and Paused takes one out of its lane', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'vigil-lanes')
    await page.goto('/settings')

    // Act
    await page.locator('aside').getByRole('link', { name: 'Vigil' }).click()

    // Assert: each repository once, in the lane it matches first
    await expect(page).toHaveURL(/\/vigil$/)
    await expect(page.getByText('8 need attention · 2 quiet')).toBeVisible()
    await expect(namesIn(laneOf(page, 'Build red'))).toHaveText([
      'testuser/red-build',
      'testuser/red-schedule',
    ])
    await expect(namesIn(laneOf(page, 'Someone is waiting'))).toHaveText([
      'testuser/visited',
    ])
    await expect(namesIn(laneOf(page, 'Automation broken'))).toHaveText([
      'testuser/broken-updates',
    ])
    await expect(namesIn(laneOf(page, 'CI blind'))).toHaveText([
      'laststance/nsx',
      'testuser/private-project',
      'testuser/test-repo',
    ])
    await expect(namesIn(laneOf(page, "Looks maintained — isn't"))).toHaveText([
      'testuser/bots-only',
    ])
    // A fork, and one that is archived on GitHub
    await expect(page.getByText(/another-repo|create-react-app/)).toHaveCount(0)

    // Assert: why
    const red = laneOf(page, 'Build red')
    await expect(red.getByText('1 of 4 checks failing: lint')).toBeVisible()
    await expect(red.getByText("Looks maintained — isn't")).toBeVisible()
    await expect(red.getByText('E2E failing (schedule)')).toBeVisible()
    await expect(page.getByText('@visitor waiting 857d')).toBeVisible()
    await expect(page.getByText('Dependabot Updates failing 14d')).toBeVisible()
    await expect(
      page.getByText('Pushed 4d ago, last real commit 2mo ago'),
    ).toBeVisible()

    // Act: the whole row opens the details, not only the button at its end
    await red.getByText('E2E failing (schedule)').click({ force: true })
    const details = page.getByRole('dialog', { name: 'testuser/red-schedule' })
    await expect(
      details.getByRole('listitem').filter({ hasText: 'Build red' }),
    ).toHaveText('Build red · E2E failing (schedule)')
    await details
      .getByRole('combobox', { name: 'Stage of testuser/red-schedule' })
      .click()
    await page.getByRole('option', { name: 'Paused' }).click()

    // Assert: at once, and the row that took its place has the focus
    await expect(page.getByText('7 need attention · 3 quiet')).toBeVisible()
    await expect(
      details.getByText(
        'It is quiet all the same, because its stage is Paused.',
      ),
    ).toBeVisible()
    await expect(page.getByText('moved to Paused')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(details).toBeHidden()
    await expect(detailsButtonOf(page, 'visited')).toBeFocused()
    await quietButtonOf(page).click()
    await expect(
      namesIn(page.getByRole('region', { name: 'Quiet repositories' })),
    ).toHaveText(['testuser/asleep', 'testuser/calm', 'testuser/red-schedule'])

    // Assert: it was stored
    await page.reload()
    await expect(page.getByText('7 need attention · 3 quiet')).toBeVisible()
  })

  // Value: protects=the page can be read through without a mouse, and a key typed in a layer over it changes nothing below; fails_when=J skips a row or stops at the end of a lane, a key works through the details or the palette, or E opens the list out of sight or loses the focus; why_new=new keys; seam=as above; no_claim=none beyond protects
  test('J and K lead from row to row, Enter opens one, E the quiet list, and none works under a layer', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'vigil-lanes')
    await page.goto('/vigil')
    await expect(page.getByText('8 need attention · 2 quiet')).toBeVisible()

    // Act & Assert: over the end of a lane and back
    await page.keyboard.press('k')
    await expect(page.locator('main button:focus')).toHaveCount(0)
    await page.keyboard.press('j')
    await expect(detailsButtonOf(page, 'red-build')).toBeFocused()
    await page.keyboard.press('j')
    await page.keyboard.press('j')
    await expect(detailsButtonOf(page, 'visited')).toBeFocused()
    await page.keyboard.press('k')
    await expect(detailsButtonOf(page, 'red-schedule')).toBeFocused()
    await page.keyboard.press('Control+j')
    await expect(detailsButtonOf(page, 'red-schedule')).toBeFocused()

    // Act & Assert: the details
    await page.keyboard.press('Enter')
    const details = page.getByRole('dialog', { name: 'testuser/red-schedule' })
    await expect(details).toBeVisible()
    await page.keyboard.press('e')
    await page.keyboard.press('j')
    await expect(quietButtonOf(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(details.locator(':focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(detailsButtonOf(page, 'red-schedule')).toBeFocused()

    // Act & Assert: the command palette
    await page.keyboard.press('ControlOrMeta+k')
    const search = page.getByPlaceholder('Find a repository or command')
    await search.pressSequentially('je')
    await expect(search).toHaveValue('je')
    await expect(quietButtonOf(page)).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Escape')
    await expect(search).toHaveCount(0)

    // Act & Assert: the quiet list, whose rows the keys reach too
    await page.keyboard.press('e')
    await expect(detailsButtonOf(page, 'asleep')).toBeInViewport()
    for (let row = 0; row < 12; row += 1) await page.keyboard.press('j')
    await expect(detailsButtonOf(page, 'calm')).toBeFocused()
    await page.keyboard.press('e')
    await expect(detailsButtonOf(page, 'calm')).toHaveCount(0)
    await expect(quietButtonOf(page)).toBeFocused()
  })

  // Value: protects=a query that fails is said, and nothing is called quiet or fine because of it; fails_when=the page breaks, the unanswered land in quiet, or an empty lane still says that all is well; why_new=new page; seam=the mock answers 502 to one query; no_claim=a query that answers in part, see vigil-facts.test.ts
  test('without an answer about the commits says so and calls nothing quiet but what was set aside', async ({
    page,
  }) => {
    // Arrange
    const { error } = await database.from('repository_portfolio').insert({
      user_id: TEST_USER_ID,
      github_repo_id: 3,
      stage: 'Paused',
    })
    expect(error).toBeNull()
    await useGitHubScenario(page, 'vigil-unanswered')

    // Act
    await page.goto('/vigil')

    // Assert
    await expect(
      page.getByText('GitHub did not answer for 2 repositories.'),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Reload page' }),
    ).toBeVisible()
    await expect(page.getByText('0 need attention · 1 quiet')).toBeVisible()
    await expect(page.getByText('Every build is green')).toBeVisible()
    await expect(
      page.getByText('None among the repositories GitHub answered for'),
    ).toHaveCount(2)
    await quietButtonOf(page).click()
    await expect(
      namesIn(page.getByRole('region', { name: 'Quiet repositories' })),
    ).toHaveText(['testuser/private-project'])
  })

  // Value: protects=on a phone a row reads from the name to the reason, and nothing sticks out; fails_when=the columns of the wide list stay, or the band or a badge is wider than the row; why_new=new row; seam=as above; no_claim=a name of 100 letters, see names-that-cannot-break.spec.ts
  test('on a phone a row has the name and the age first, then the weeks, then the reason', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 375, height: 812 })
    await useGitHubScenario(page, 'vigil-lanes')
    await page.goto('/vigil')
    const row = page.getByRole('listitem').filter({ hasText: 'red-build' })
    await expect(row).toBeVisible()

    // Act
    const measure = async (part: Locator) => (await part.boundingBox())!
    const name = await measure(row.getByRole('heading'))
    const age = await measure(row.getByText('No real commit'))
    const weeks = await measure(
      row.getByRole('img', { name: '13 weeks, oldest first: 13 bots only' }),
    )
    const reason = await measure(row.getByText('1 of 4 checks failing: lint'))

    // Assert
    expect(age.x).toBeGreaterThanOrEqual(name.x + name.width)
    expect(age.y).toBeLessThan(name.y + name.height)
    expect(weeks.y).toBeGreaterThanOrEqual(name.y + name.height)
    expect(weeks.width).toBe(128)
    expect(reason.y).toBeGreaterThanOrEqual(weeks.y + weeks.height)
    expect(
      await page
        .locator('main')
        .evaluate((main) => main.scrollWidth - main.clientWidth),
    ).toBe(0)
  })
})
