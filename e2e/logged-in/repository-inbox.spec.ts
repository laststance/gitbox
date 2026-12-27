/**
 * Repository Inbox E2E Tests
 *
 * The page `/inbox` in a browser: the list before the counts, a stage that is
 * saved and survives a reload, a selection over more than one page of rows,
 * the address, the details panel, the keyboard and a phone.
 *
 * GitHub is the mock of `mocks/handlers/github.ts`: five repositories, all on
 * the seeded board, or sixty with the scenario `many-repositories`. The rows
 * of `repository_portfolio` are real, and each test starts without one.
 *
 * @see src/tests/unit/components/Portfolio/RepositoryInbox.test.tsx
 */

import type { Locator, Page, Request, Route } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  createServiceRoleSupabaseClient,
  querySupabase,
  TEST_USER_ID,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'
import { serverFetch } from '../helpers/server-fetch'

/** GitHub ids of two mock repositories. */
const TEST_REPO_ID = 1
const NSX_ID = 5

/** A phone held upright. */
const PHONE_VIEWPORT = { width: 375, height: 812 }

interface PortfolioRow {
  github_repo_id: number
  stage: string
  priority: string
  next_action: string
}

/** Every row the test user has in `repository_portfolio`, by repository id. */
async function readEntries(): Promise<Map<number, PortfolioRow>> {
  const rows = await querySupabase<PortfolioRow>('repository_portfolio', {
    user_id: TEST_USER_ID,
  })
  return new Map(rows.map((row) => [row.github_repo_id, row]))
}

async function removeEntries(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`removeEntries failed: ${error.message}`)
}

const rowNames = (page: Page): Locator =>
  page
    .getByRole('list', { name: 'Repositories' })
    .getByRole('heading', { level: 2 })

const stageOf = (page: Page, repository: string): Locator =>
  page.getByRole('combobox', { name: `Stage of ${repository}` })

const detailsOf = (page: Page, repository: string): Locator =>
  page.getByRole('button', { name: `Details of ${repository}` })

/** Opens a menu and picks an option. */
async function choose(
  page: Page,
  menu: Locator,
  optionName: string,
): Promise<void> {
  await menu.click()
  await page.getByRole('option', { name: optionName, exact: true }).click()
}

/** Reads what is left of an answer. */
async function readToTheEnd(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<void> {
  while (!(await reader.read()).done);
}

const isSave = (request: Request): boolean =>
  request.method() === 'POST' &&
  request.headers()['next-action'] !== undefined &&
  new URL(request.url()).pathname === '/inbox'

/**
 * Lets the test decide when and how a save goes on. On the context: a request
 * of the page passes the worker of the mock GitHub, and `page.route` does not
 * see it behind that.
 */
async function interceptSaves(
  page: Page,
  handle: (route: Route) => Promise<void>,
): Promise<void> {
  await page
    .context()
    .route('**/inbox**', async (route) =>
      isSave(route.request()) ? handle(route) : route.fallback(),
    )
}

test.describe('Repository Inbox', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(removeEntries)
  test.afterAll(removeEntries)

  test('lists every repository of GitHub, the last push first, and is titled after itself', async ({
    page,
  }) => {
    // Act
    await page.goto('/inbox')

    // Assert
    await expect(page).toHaveTitle('Repository Inbox | GitBox')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Repository Inbox' }),
    ).toBeVisible()
    await expect(rowNames(page)).toHaveText([
      'laststance/nsx',
      'testuser/test-repo',
      'testuser/private-project',
      'testuser/another-repo',
      'laststance/create-react-app-vite',
    ])
    await expect(
      page.getByRole('button', { name: 'All repositories 5' }),
    ).toBeVisible()
    await expect(page.getByText('0 of 5 out of Inbox')).toBeVisible()
    await expect(page.getByText('3 issues · 1 PR')).toBeVisible()
  })

  test('sends the first row before GitHub has counted issues and pull requests', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'counts-held')
    const cookies = await page.context().cookies()

    // Act: read the answer until the first row is in it
    const response = await serverFetch('/inbox', {
      headers: {
        cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
      },
    })
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let html = ''
    let isDone = false
    while (!isDone && !html.includes('Details of laststance/nsx')) {
      const chunk = await reader.read()
      isDone = chunk.done
      html += decoder.decode(chunk.value, { stream: true })
    }
    // A server that waited for the counts would send them right behind the row
    const isOpenAfterRow = await Promise.race([
      readToTheEnd(reader).then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1000)),
    ])
    await reader.cancel()

    // Assert: the row is there and the answer still open, for the counts
    expect(html).toContain('Details of laststance/nsx')
    expect(isOpenAfterRow).toBe(true)
  })

  test('hydrates without an error while the answer is still open', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'counts-held')
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    // Act: a press that works shows that the page has hydrated
    await page.goto('/inbox', { waitUntil: 'commit' })
    await page.getByRole('button', { name: 'All repositories 5' }).click()
    await expect(
      page.getByRole('button', { name: 'All repositories 5' }),
    ).toHaveAttribute('aria-pressed', 'true')

    // Assert
    expect(errors.filter((text) => /hydrat|#418|#423/i.test(text))).toEqual([])
  })

  test('works while the counts are on their way: Needs attention waits, a stage does not', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'counts-held')
    await page.goto('/inbox', { waitUntil: 'commit' })

    // Act
    await page
      .getByRole('button', { name: /^Needs attention.*Loading counts…$/ })
      .click()
    const status = page.getByRole('status').filter({ hasText: 'Loading' })
    await expect(status).toHaveText('Loading counts…')
    await page.getByRole('button', { name: 'Inbox 5', exact: true }).click()
    await choose(page, stageOf(page, 'laststance/nsx'), 'Active')

    // Assert
    await expect(rowNames(page)).toHaveCount(4)
    await expect
      .poll(async () => (await readEntries()).get(NSX_ID)?.stage)
      .toBe('Active')
  })

  test('says "Counts unavailable" in every row when GitHub does not count', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'counts-failing')

    // Act
    await page.goto('/inbox')

    // Assert
    await expect(rowNames(page)).toHaveCount(5)
    await expect(
      page.getByText('Counts unavailable', { exact: true }),
    ).toHaveCount(5)
    await expect(
      page.getByText('Counts unavailable for 5 repositories'),
    ).toBeVisible()
    await expect(page.getByText(/\d+ issues? · \d+ PRs?/)).toHaveCount(0)
  })

  test('"Try again" brings the repositories when GitHub answers again', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'list-failing')
    await page.goto('/inbox')
    await expect(
      page.getByRole('heading', { name: 'Failed to load your repositories' }),
    ).toBeVisible()
    await useGitHubScenario(page, 'counts-failing')

    // Act
    await page.getByRole('button', { name: 'Try again' }).click()

    // Assert: the list arrived, without loading the page again
    await expect(rowNames(page)).toHaveCount(5)
  })

  test('offers to sign in when GitHub refuses the token, and leads back here', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'token-rejected')
    await page.goto('/inbox')

    // Act
    await page.getByRole('link', { name: 'Sign in' }).click()

    // Assert
    await expect(page).toHaveURL('/login?next=/inbox')
    await expect(
      page.locator('input[name="next"]').filter({ visible: false }),
    ).toHaveValue('/inbox')
  })

  test.describe('a stage', () => {
    test('takes a repository out of Inbox at once and is still there after a reload', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox')

      // Act
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')

      // Assert
      await expect(
        page.getByText('laststance/nsx moved to Active'),
      ).toBeVisible()
      await expect(rowNames(page)).toHaveCount(4)
      await expect(page.getByText('1 of 5 out of Inbox')).toBeVisible()
      await page.getByRole('button', { name: 'All repositories 5' }).click()
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Active')
      await page.reload()
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Active')
    })

    test('is shown before the server answers, for two repositories at once', async ({
      page,
    }) => {
      // Arrange: no save gets an answer until the test lets it go
      const { promise: isReleased, resolve: release } =
        Promise.withResolvers<void>()
      await interceptSaves(page, async (route) => {
        await isReleased
        await route.continue()
      })
      await page.goto('/inbox?view=all')

      // Act
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')
      await choose(page, stageOf(page, 'testuser/test-repo'), 'Paused')

      // Assert
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Active')
      await expect(stageOf(page, 'testuser/test-repo')).toHaveText('Paused')
      expect((await readEntries()).size).toBe(0)
      release()
      await expect.poll(async () => (await readEntries()).size).toBe(2)
    })

    test('changed twice while the view changes ends as the second one', async ({
      page,
    }) => {
      // Arrange: the first save waits. A change of the address used to send
      // the second beside it, and the first then landed last
      const { promise: isReleased, resolve: release } =
        Promise.withResolvers<void>()
      let saveCount = 0
      await interceptSaves(page, async (route) => {
        saveCount += 1
        if (saveCount === 1) await isReleased
        await route.continue()
      })
      await page.goto('/inbox?view=all')

      // Act
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')
      await choose(page, stageOf(page, 'laststance/nsx'), 'Paused')
      await choose(page, page.getByRole('combobox', { name: 'Sort' }), 'Name')
      await expect(page).toHaveURL('/inbox?view=all&sort=name')
      const saveCountBeforeAnswer = saveCount
      release()

      // Assert
      await expect
        .poll(async () => (await readEntries()).get(NSX_ID)?.stage)
        .toBe('Paused')
      expect(saveCountBeforeAnswer).toBe(1)
      expect(saveCount).toBe(2)
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Paused')
    })

    test('the server refuses goes back, with the message of the server', async ({
      page,
    }) => {
      // Arrange: the request names a stage the server does not know
      await interceptSaves(page, async (route) =>
        route.continue({
          postData: route.request().postData()?.replace('Active', 'Lifecycle'),
        }),
      )
      await page.goto('/inbox')

      // Act
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')

      // Assert
      await expect(
        page.getByText('Choose a stage from the list.'),
      ).toBeVisible()
      await expect(rowNames(page)).toHaveCount(5)
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Inbox')
      expect((await readEntries()).size).toBe(0)
    })

    test('without an answer in 15 seconds stays, and "Reload page" shows what was saved', async ({
      page,
    }) => {
      // Arrange
      await page.clock.install()
      await interceptSaves(page, async () => undefined)
      await page.goto('/inbox?view=all')
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')

      // Act
      await page.clock.runFor(15_000)

      // Assert
      await expect(
        page.getByText('Could not confirm that the change was saved'),
      ).toBeVisible()
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Active')
      await page.getByRole('button', { name: 'Reload page' }).click()
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Inbox')
    })

    test('is still the new one after Back from another page', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox?view=all')
      await choose(page, stageOf(page, 'laststance/nsx'), 'Active')
      await expect(
        page.getByText('laststance/nsx moved to Active'),
      ).toBeVisible()

      // Act
      await page.getByRole('link', { name: 'Boards', exact: true }).click()
      await expect(page).toHaveTitle('My Boards | GitBox')
      await page.goBack()

      // Assert
      await expect(stageOf(page, 'laststance/nsx')).toHaveText('Active')
    })
  })

  test('moves every match with one request, also the rows that are not shown', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'many-repositories')
    let saveCount = 0
    page.on('request', (request) => {
      if (isSave(request)) saveCount += 1
    })
    await page.goto('/inbox?q=sample')
    await expect(rowNames(page)).toHaveCount(50)
    await expect(
      page.getByRole('button', { name: 'Show 5 more' }),
    ).toBeVisible()

    // Act
    await page
      .getByRole('checkbox', { name: 'Select all matching repositories' })
      .click()
    await expect(page.getByText('55 selected')).toBeVisible()
    await choose(
      page,
      page.getByRole('combobox', { name: 'Move selected to' }),
      'Someday',
    )

    // Assert
    await expect(
      page.getByText('55 repositories moved to Someday'),
    ).toBeVisible()
    await expect(page.getByText('No repository matches.')).toBeVisible()
    await expect(page.getByText('55 of 60 out of Inbox')).toBeVisible()
    const entries = [...(await readEntries()).values()]
    expect(entries.filter(({ stage }) => stage === 'Someday')).toHaveLength(55)
    expect(saveCount).toBe(1)
  })

  test('"Show 10 more" shows the rest and goes on at the first new row, and another order starts with 50 again', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'many-repositories')
    await page.goto('/inbox?sort=name')
    await expect(rowNames(page)).toHaveCount(50)

    // Act
    await page.getByRole('button', { name: 'Show 10 more' }).click()

    // Assert
    await expect(rowNames(page)).toHaveCount(60)
    await expect(detailsOf(page, 'testuser/sample-47')).toBeFocused()
    await expect(
      page.getByRole('button', { name: /^Show \d+ more$/ }),
    ).toHaveCount(0)
    await choose(
      page,
      page.getByRole('combobox', { name: 'Sort' }),
      'Oldest push',
    )
    await expect(rowNames(page)).toHaveCount(50)
  })

  test('a reload shows the same view, search, filter, order and open repository', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/inbox')
    await page.getByRole('button', { name: 'All repositories 5' }).click()
    await page
      .getByRole('searchbox', { name: 'Search repositories' })
      .fill('typescript')
    await choose(
      page,
      page.getByRole('combobox', { name: 'Filter' }),
      'Open issues',
    )
    await choose(page, page.getByRole('combobox', { name: 'Sort' }), 'Name')
    await detailsOf(page, 'testuser/test-repo').click()
    await expect(page).toHaveURL(
      '/inbox?view=all&q=typescript&filter=open-issues&sort=name&repo=testuser%2Ftest-repo',
    )

    // Act
    await page.reload()

    // Assert
    const panel = page.getByRole('dialog', { name: 'testuser/test-repo' })
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(rowNames(page)).toHaveText([
      'laststance/create-react-app-vite',
      'testuser/test-repo',
    ])
    await expect(
      page.getByRole('button', { name: 'All repositories 5' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page.getByRole('searchbox', { name: 'Search repositories' }),
    ).toHaveValue('typescript')
    await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveText(
      'Open issues',
    )
    await expect(page.getByRole('combobox', { name: 'Sort' })).toHaveText(
      'Name',
    )
  })

  test('the link of the page in the sidebar shows the usual view again', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/inbox')
    await page.getByRole('button', { name: 'Maintenance 0' }).click()
    await expect(page).toHaveURL('/inbox?view=maintenance')

    // Act
    await page.getByRole('link', { name: 'Repository Inbox' }).click()

    // Assert
    await expect(page).toHaveURL('/inbox')
    await expect(rowNames(page)).toHaveCount(5)
  })

  test.describe('the details', () => {
    test('save the next action and keep the stage, and a stage keeps the next action', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox?view=all')
      await detailsOf(page, 'testuser/test-repo').click()
      const panel = page.getByRole('dialog', { name: 'testuser/test-repo' })
      await choose(page, stageOf(page, 'testuser/test-repo'), 'Polish')

      // Act
      await panel
        .getByRole('textbox', { name: 'Next action' })
        .fill('Publish the guide')
      await choose(
        page,
        panel.getByRole('combobox', { name: 'Priority' }),
        'High',
      )
      await panel.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByText('testuser/test-repo saved')).toBeVisible()
      await choose(page, stageOf(page, 'testuser/test-repo'), 'Waiting')

      // Assert
      await expect
        .poll(async () => (await readEntries()).get(TEST_REPO_ID))
        .toMatchObject({
          stage: 'Waiting',
          priority: 'High',
          next_action: 'Publish the guide',
        })
      await page.keyboard.press('Escape')
      await expect(page.getByText('Next: Publish the guide')).toBeVisible()
      await expect(page.getByText('High priority')).toBeVisible()
    })

    test('ask before an unsaved next action is lost to Escape or a press outside', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox')
      await detailsOf(page, 'laststance/nsx').click()
      const field = page.getByRole('textbox', { name: 'Next action' })
      await field.fill('Ship it')
      const question = page.getByRole('alertdialog', {
        name: 'Discard your changes?',
      })

      // Act and assert: Escape
      await page.keyboard.press('Escape')
      await question.getByRole('button', { name: 'Keep Editing' }).click()
      await expect(question).toBeHidden()
      await expect(field).toHaveValue('Ship it')

      // Act and assert: a press on the page behind the panel
      await page.mouse.click(300, 400)
      await question.getByRole('button', { name: 'Discard Changes' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(detailsOf(page, 'laststance/nsx')).toBeFocused()
      expect((await readEntries()).size).toBe(0)
    })

    test('lead to the card of the repository on its board', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox')
      await detailsOf(page, 'testuser/test-repo').click()

      // Act
      await page.getByRole('link', { name: 'Test Board' }).click()

      // Assert
      await expect(page).toHaveTitle('Test Board | GitBox')
      await expect(
        page.locator('[data-repo-card-id]:focus').getByTestId('repo-name'),
      ).toHaveText('testuser/test-repo')
    })
  })

  test('works with the keyboard alone: search, stage, next row, details, back to the row', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/inbox')
    await expect(rowNames(page)).toHaveCount(5)
    await page.waitForLoadState('networkidle')

    // Act and assert: / leads to the search
    await page.keyboard.press('/')
    await expect(
      page.getByRole('searchbox', { name: 'Search repositories' }),
    ).toBeFocused()

    // A stage takes the row away, and the focus goes to the row after it
    await stageOf(page, 'laststance/nsx').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'Inbox' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'Active' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(rowNames(page)).toHaveCount(4)
    await expect(stageOf(page, 'testuser/test-repo')).toBeFocused()

    // Tab leads to the details, Enter opens them, Escape comes back
    await page.keyboard.press('Tab')
    await expect(detailsOf(page, 'testuser/test-repo')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('dialog', { name: 'testuser/test-repo' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(detailsOf(page, 'testuser/test-repo')).toBeFocused()
  })

  test('the command palette leads to the page', async ({ page }) => {
    // Arrange
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

    // Act
    await page.keyboard.press('ControlOrMeta+k')
    await page
      .getByPlaceholder('Search repositories and commands…')
      .fill('inbox')
    await page.keyboard.press('Enter')

    // Assert
    await expect(page).toHaveURL('/inbox')
    await expect(rowNames(page)).toHaveCount(5)
  })

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE_VIEWPORT, hasTouch: true })

    test('nothing lies outside the screen, and the details cover it', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/inbox')
      await expect(rowNames(page)).toHaveCount(5)

      // Act
      const widthOfPage = await page.locator('main').evaluate((main) => ({
        visible: main.clientWidth,
        content: main.scrollWidth,
      }))
      const stageBox = await stageOf(page, 'laststance/nsx').boundingBox()
      const nameBox = await page
        .getByRole('heading', { name: 'laststance/nsx' })
        .boundingBox()
      // By its place: the button of the row lies over the name
      await page.touchscreen.tap(nameBox!.x + 10, nameBox!.y + 10)
      const panel = page.getByRole('dialog', { name: 'laststance/nsx' })
      await expect(panel).toBeVisible()

      // Assert
      expect(widthOfPage.content).toBe(widthOfPage.visible)
      expect(stageBox!.x + stageBox!.width).toBeLessThanOrEqual(375)
      await expect
        .poll(async () => {
          const box = await panel.boundingBox()
          return box && [Math.round(box.x), Math.round(box.width)]
        })
        .toEqual([0, 375])
    })

    test('the chosen view is in sight, also when the address chose it', async ({
      page,
    }) => {
      // Act
      await page.goto('/inbox?view=maintenance')

      // Assert
      await expect(
        page.getByRole('button', { name: 'Maintenance 0' }),
        // Not 1: the edge of the strip can lie on a part of a pixel
      ).toBeInViewport({ ratio: 0.95 })
    })

    test('the stage of a row changes under a finger', async ({ page }) => {
      // Arrange
      await page.goto('/inbox')

      // Act
      await stageOf(page, 'laststance/nsx').tap()
      await page.getByRole('option', { name: 'Done', exact: true }).tap()

      // Assert
      await expect(rowNames(page)).toHaveCount(4)
      await expect
        .poll(async () => (await readEntries()).get(NSX_ID)?.stage)
        .toBe('Done')
    })
  })
})
