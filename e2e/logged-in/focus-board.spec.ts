/**
 * Focus Board E2E Tests
 *
 * The page `/focus` in a browser: which repositories are on it, a card that
 * is dragged with the mouse, a finger and the keyboard, a refused move, the
 * limit of `Now`, `Compare`, and the columns at three widths.
 *
 * GitHub is the mock of `mocks/handlers/github.ts`: five repositories, four of
 * them on the seeded board, or sixty with the scenario `many-repositories`. A
 * fifth card of that board has a repository the mock does not know. The rows
 * of `repository_portfolio` are real, and each test starts without one: the
 * four cards stand in `Later`.
 *
 * @see src/tests/unit/components/Portfolio/FocusBoard.test.tsx
 */

import type { Locator, Page, Request, Route } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { cdpDragAndDrop } from '../helpers/cdp-drag'
import {
  createServiceRoleSupabaseClient,
  querySupabase,
  TEST_USER_ID,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

/** GitHub ids of mock repositories. */
const TEST_REPO_ID = 1
const NSX_ID = 5
/** `testuser/sample-01`, on no board. */
const SAMPLE_1_ID = 1001

/** A phone held upright. */
const PHONE_VIEWPORT = { width: 375, height: 812 }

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

async function removeEntries(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`removeEntries failed: ${error.message}`)
}

/** Gives stages as an earlier visit would have. */
async function giveStages(stageById: Record<number, string>): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .insert(
      Object.entries(stageById).map(([id, stage]) => ({
        user_id: TEST_USER_ID,
        github_repo_id: Number(id),
        stage,
      })),
    )
  if (error) throw new Error(`giveStages failed: ${error.message}`)
}

const column = (page: Page, name: string): Locator =>
  page.getByRole('region', { name, exact: true })

const cardsIn = (page: Page, columnName: string): Locator =>
  column(page, columnName).getByRole('heading', { level: 3 })

const handleOf = (page: Page, repository: string): Locator =>
  page.getByRole('button', { name: `Move ${repository}`, exact: true })

/** Drags a card by its handle to the middle of a column. */
async function dragTo(
  page: Page,
  repository: string,
  columnName: string,
): Promise<void> {
  await cdpDragAndDrop(
    page,
    `button[aria-label="Move ${repository}"]`,
    `section:has(h2:text-is("${columnName}"))`,
    { stepDelay: 20 },
  )
}

/** What a screen reader hears of the board. The sidebar has a region of its own. */
const heardOnTheBoard = (page: Page): Locator =>
  page.locator('main [id^="DndLiveRegion"]')

/** Lifts a card with the keyboard, and waits until the next key counts. */
async function pickUp(page: Page, repository: string): Promise<void> {
  await handleOf(page, repository).focus()
  await page.keyboard.press('Space')
  await expect(heardOnTheBoard(page)).toContainText(`${repository} is over`)
  // dnd-kit listens for the other keys from its next task on
  await page.evaluate(async () => new Promise((resolve) => setTimeout(resolve)))
}

const isSave = (request: Request): boolean =>
  request.method() === 'POST' &&
  request.headers()['next-action'] !== undefined &&
  new URL(request.url()).pathname === '/focus'

/** Lets the test decide when and how a save goes on. */
async function interceptSaves(
  page: Page,
  handle: (route: Route) => Promise<void>,
): Promise<void> {
  // Not page.route: the worker of the mock GitHub stands before it
  await page
    .context()
    .route('**/focus**', async (route) =>
      isSave(route.request()) ? handle(route) : route.fallback(),
    )
}

/** Counts the saves from now on. */
function countSaves(page: Page): () => number {
  let count = 0
  page.on('request', (request) => {
    if (isSave(request)) count += 1
  })
  return () => count
}

test.describe('Focus Board', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(removeEntries)
  test.afterAll(removeEntries)

  test('shows a repository on no board as soon as Repository Inbox gave it a stage, also after Back', async ({
    page,
  }) => {
    // Arrange: the first save waits until the test lets it go
    await useGitHubScenario(page, 'many-repositories')
    const { promise: isReleased, resolve: release } =
      Promise.withResolvers<void>()
    await page.context().route('**/inbox**', async (route) => {
      if (route.request().method() === 'POST') await isReleased
      await route.continue()
    })
    await page.goto('/focus')
    await expect(page).toHaveTitle('Focus Board | GitBox')
    await expect(cardsIn(page, 'Later')).toHaveCount(4)
    const giveStageOnInbox = async (repository: string): Promise<void> => {
      await page
        .getByRole('combobox', { name: `Stage of ${repository}` })
        .click()
      await page.getByRole('option', { name: 'Active', exact: true }).click()
    }

    // Act: with the link of the sidebar, before the server has the stage
    await page.getByRole('link', { name: 'Repository Inbox' }).click()
    await giveStageOnInbox('testuser/sample-01')
    await page.getByRole('link', { name: 'Focus Board' }).click()
    await expect(cardsIn(page, 'Later')).toHaveCount(4)
    await expect(cardsIn(page, 'Now')).toHaveCount(0)
    release()

    // Assert: it comes by itself, and the others on no board do not
    await expect(cardsIn(page, 'Now')).toHaveText(['testuser/sample-01'])
    await expect(column(page, 'Now').getByText('On no board')).toBeVisible()
    await expect(cardsIn(page, 'Later')).toHaveCount(4)

    // Act: with Back, which shows the page as it was
    await page.getByRole('link', { name: 'Repository Inbox' }).click()
    await giveStageOnInbox('testuser/sample-02')
    await expect(
      page.getByText('testuser/sample-02 moved to Active'),
    ).toBeVisible()
    await page.goBack()

    // Assert
    await expect(cardsIn(page, 'Now')).toHaveText([
      'testuser/sample-01',
      'testuser/sample-02',
    ])
  })

  test('a drag from Later to Now saves Active, and it is still there after a reload', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/focus')

    // Act
    await dragTo(page, 'laststance/nsx', 'Now')

    // Assert
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect(cardsIn(page, 'Later')).toHaveCount(3)
    await expect(column(page, 'Now').getByText('1 / 5')).toBeVisible()
    await expect.poll(readStages).toEqual({ [NSX_ID]: 'Active' })
    await page.reload()
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
  })

  test('a drop on the own column sends nothing and keeps Polish, and one beside the columns too', async ({
    page,
  }) => {
    // Arrange
    await giveStages({ [NSX_ID]: 'Polish' })
    await page.goto('/focus')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    const readSaveCount = countSaves(page)

    // Act
    await dragTo(page, 'laststance/nsx', 'Now')
    await cdpDragAndDrop(
      page,
      'button[aria-label="Move laststance/nsx"]',
      'h1:text-is("Focus Board")',
      { stepDelay: 20 },
    )

    // Assert
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect(
      page.getByRole('button', { name: 'Ship laststance/nsx' }),
    ).toBeVisible()
    expect(readSaveCount()).toBe(0)
    expect(await readStages()).toEqual({ [NSX_ID]: 'Polish' })
  })

  test('a refused move goes back with the message of the server, and a card moved meanwhile stays', async ({
    page,
  }) => {
    // Arrange: the first save waits, and then names a stage nobody knows
    const { promise: isReleased, resolve: release } =
      Promise.withResolvers<void>()
    const readSaveCount = countSaves(page)
    await interceptSaves(page, async (route) => {
      if (readSaveCount() > 1) return route.continue()
      await isReleased
      return route.continue({
        postData: route.request().postData()?.replace('Active', 'Lifecycle'),
      })
    })
    await page.goto('/focus')

    // Act: both are in their new column before the first save was answered
    await dragTo(page, 'laststance/nsx', 'Now')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await dragTo(page, 'testuser/test-repo', 'Waiting')
    await expect(cardsIn(page, 'Waiting')).toHaveText(['testuser/test-repo'])
    release()

    // Assert
    await expect(page.getByText('Choose a stage from the list.')).toBeVisible()
    await expect(cardsIn(page, 'Now')).toHaveCount(0)
    await expect(cardsIn(page, 'Later')).toHaveCount(3)
    await expect(cardsIn(page, 'Waiting')).toHaveText(['testuser/test-repo'])
    await expect.poll(readStages).toEqual({ [TEST_REPO_ID]: 'Waiting' })
  })

  test('warns above five in Now, also while a search hides cards, and not with five', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'many-repositories')
    await giveStages({
      1001: 'Active',
      1002: 'Active',
      1003: 'Active',
      1004: 'Polish',
      1005: 'Polish',
      1006: 'Active',
    })
    const warning = page.getByText(/^Now is \d over the limit/)

    // Act
    await page.goto('/focus?q=sample-06')

    // Assert
    await expect(cardsIn(page, 'Now')).toHaveText(['testuser/sample-06'])
    await expect(column(page, 'Now').getByText('6 / 5')).toBeVisible()
    await expect(warning).toHaveText(
      'Now is 1 over the limit. Move 1 repository to Waiting or Later.',
    )

    // Act: one leaves
    await dragTo(page, 'testuser/sample-06', 'Waiting')

    // Assert
    await expect(column(page, 'Now').getByText('5 / 5')).toBeVisible()
    await expect(warning).toHaveCount(0)
  })

  test('the button of a card leads through Active, Polish, Done and Active, with the focus on it', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/focus')
    const press = async (label: string): Promise<void> => {
      const button = page.getByRole('button', {
        name: `${label} laststance/nsx`,
        exact: true,
      })
      await expect(button).toBeFocused()
      await page.keyboard.press('Enter')
    }
    await page
      .getByRole('button', { name: 'Start laststance/nsx', exact: true })
      .focus()

    // Act + Assert
    await press('Start')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await press('Polish')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await press('Ship')
    await expect(cardsIn(page, 'Shipped')).toHaveText(['laststance/nsx'])
    await expect.poll(readStages).toEqual({ [NSX_ID]: 'Done' })
    await press('Reopen')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect.poll(readStages).toEqual({ [NSX_ID]: 'Active' })
  })

  test('the keyboard moves a card from Later to Now, and Escape puts it back', async ({
    page,
  }) => {
    // Arrange: four columns beside each other
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/focus')
    const heard = heardOnTheBoard(page)

    // Act: two columns to the left
    await pickUp(page, 'laststance/nsx')
    await page.keyboard.press('ArrowLeft')
    await expect(heard).toHaveText('laststance/nsx is over Waiting.')
    await page.keyboard.press('ArrowLeft')
    await expect(heard).toHaveText('laststance/nsx is over Now.')
    await page.keyboard.press('Space')

    // Assert
    await expect(heard).toHaveText('laststance/nsx moved to Now.')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect(handleOf(page, 'laststance/nsx')).toBeFocused()
    await expect.poll(readStages).toEqual({ [NSX_ID]: 'Active' })

    // Act: to the right, and back with Escape
    const readSaveCount = countSaves(page)
    await pickUp(page, 'laststance/nsx')
    await page.keyboard.press('ArrowRight')
    await expect(heard).toHaveText('laststance/nsx is over Waiting.')
    await page.keyboard.press('Escape')

    // Assert
    await expect(heard).toHaveText('laststance/nsx is back in Now.')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect(handleOf(page, 'laststance/nsx')).toBeFocused()

    // Act: / leads to the search in the middle of a drag. The space of the
    // search must not drop the card
    await pickUp(page, 'laststance/nsx')
    await page.keyboard.press('ArrowRight')
    await expect(heard).toHaveText('laststance/nsx is over Waiting.')
    await page.keyboard.press('/')
    await expect(heard).toHaveText('laststance/nsx is back in Now.')
    await page.keyboard.type('laststance nsx')

    // Assert
    await expect(
      page.getByRole('searchbox', { name: 'Search repositories' }),
    ).toHaveValue('laststance nsx')
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    expect(readSaveCount()).toBe(0)
  })

  test('the keyboard reaches a column that is out of sight', async ({
    page,
  }) => {
    // Arrange: two rows, and six cards push the second one down
    await useGitHubScenario(page, 'many-repositories')
    await giveStages({
      1001: 'Active',
      1002: 'Active',
      1003: 'Active',
      1004: 'Active',
      1005: 'Active',
      1006: 'Active',
    })
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/focus?sort=name')
    const later = page.getByRole('heading', { level: 2, name: 'Later' })
    await expect(cardsIn(page, 'Now')).toHaveCount(6)
    await expect(later).not.toBeInViewport()
    const heard = heardOnTheBoard(page)

    // Act + Assert: Escape brings the page back too
    await pickUp(page, 'testuser/sample-01')
    await page.keyboard.press('ArrowDown')
    await expect(heard).toHaveText('testuser/sample-01 is over Later.')
    await expect(later).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(handleOf(page, 'testuser/sample-01')).toBeInViewport()

    // Act
    await pickUp(page, 'testuser/sample-01')
    await page.keyboard.press('ArrowDown')
    await expect(heard).toHaveText('testuser/sample-01 is over Later.')
    await page.keyboard.press('Space')

    // Assert
    await expect(cardsIn(page, 'Later')).toHaveCount(5)
    await expect(handleOf(page, 'testuser/sample-01')).toBeFocused()
    await expect.poll(readStages).toMatchObject({ 1001: 'Someday' })
  })

  test('a mouse far down in Later drops a card on Now, and the page stays where it is', async ({
    page,
  }) => {
    // Arrange: four columns, with 24 cards in Later
    await page.setViewportSize({ width: 1440, height: 900 })
    await useGitHubScenario(page, 'many-repositories')
    await giveStages(
      Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [
          SAMPLE_1_ID + index,
          'Someday',
        ]),
      ),
    )
    await page.goto('/focus?sort=name')
    await expect(cardsIn(page, 'Later')).toHaveCount(24)
    const main = page.locator('main')
    const readScrollTop = async (): Promise<number> =>
      main.evaluate((element) => element.scrollTop)
    const handle = handleOf(page, 'testuser/sample-15')
    await handle.scrollIntoViewIfNeeded()
    await expect.poll(readScrollTop).toBeGreaterThan(500)

    // Act
    const from = (await handle.boundingBox())!
    const now = (await column(page, 'Now').boundingBox())!
    await page.mouse.move(from.x + 16, from.y + 16)
    await page.mouse.down()
    await page.mouse.move(from.x - 40, from.y + 20, { steps: 4 })
    await page.mouse.move(now.x + now.width / 2, from.y + 20, { steps: 8 })
    const scrolledTo = await readScrollTop()
    await page.mouse.up()

    // Assert: its new place is far above, out of sight
    await expect(cardsIn(page, 'Now')).toHaveText(['testuser/sample-15'])
    await expect.poll(readStages).toMatchObject({ 1015: 'Active' })
    expect(await readScrollTop()).toBe(scrolledTo)
    // The name of each column stays in sight
    await expect(
      page.getByRole('heading', { level: 2, name: 'Now' }),
    ).toBeInViewport()

    // Act: this card leaves the page, because the search asks for its stage
    await page.goto('/focus?sort=name&q=someday')
    await expect(cardsIn(page, 'Later')).toHaveCount(19)
    const start = page.getByRole('button', {
      name: 'Start testuser/sample-10',
    })
    await start.scrollIntoViewIfNeeded()
    await expect.poll(readScrollTop).toBeGreaterThan(500)
    // The mouse decides, also when the keyboard was used before it
    await page.keyboard.press('Tab')
    await start.click()

    // Assert: the focus is in the search, which is out of sight
    await expect(cardsIn(page, 'Later')).toHaveCount(18)
    await expect(
      page.getByRole('searchbox', { name: 'Search repositories' }),
    ).toBeFocused()
    expect(await readScrollTop()).toBeGreaterThan(500)
  })

  test('an archived repository stands in a closed list and comes back from its details', async ({
    page,
  }) => {
    // Arrange
    await giveStages({ [NSX_ID]: 'Archived' })
    await page.goto('/focus')
    const details = page.getByRole('button', {
      name: 'Details of laststance/nsx',
    })
    await expect(cardsIn(page, 'Later')).toHaveCount(3)
    await expect(details).toHaveCount(0)

    // Act
    await page.getByText('Archived · 1').click()
    await details.click()
    const panel = page.getByRole('dialog', { name: 'laststance/nsx' })
    const stage = panel.getByRole('combobox', {
      name: 'Stage of laststance/nsx',
    })
    await stage.click()
    await page.getByRole('option', { name: 'Active', exact: true }).click()
    // An Escape before that belongs to the list, which is still closing
    await expect(stage).toBeFocused()
    await page.keyboard.press('Escape')

    // Assert: the focus is on the card now
    await expect(panel).toBeHidden()
    await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
    await expect(details).toBeFocused()
    await expect(page.getByText(/^Archived/)).toHaveCount(0)
  })

  test('"Set next action" opens the details, and the card shows what was saved', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/focus')

    // Act
    await page
      .getByRole('button', { name: 'Set next action of laststance/nsx' })
      .click()
    const panel = page.getByRole('dialog', { name: 'laststance/nsx' })
    await panel
      .getByRole('textbox', { name: 'Next action' })
      .fill('Publish the guide')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('laststance/nsx saved')).toBeVisible()
    await page.keyboard.press('Escape')

    // Assert: the button is gone, so the focus is on the next best control
    await expect(
      column(page, 'Later').getByText('Next: Publish the guide'),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Details of laststance/nsx' }),
    ).toBeFocused()
  })

  test('a reload keeps the search, the priority, the order and the open repository', async ({
    page,
  }) => {
    // Arrange: a key needs the page to listen
    await page.goto('/focus')
    await expect(cardsIn(page, 'Later')).toHaveCount(4)
    await page.keyboard.press('/')
    const search = page.getByRole('searchbox', { name: 'Search repositories' })
    await expect(search).toBeFocused()
    await search.fill('testuser')
    await page.getByRole('combobox', { name: 'Filter' }).click()
    await page.getByRole('option', { name: 'Normal priority' }).click()
    await page.getByRole('combobox', { name: 'Sort' }).click()
    await page.getByRole('option', { name: 'Name', exact: true }).click()
    await page
      .getByRole('button', { name: 'Details of testuser/test-repo' })
      .click()
    await expect(page).toHaveURL(
      '/focus?q=testuser&priority=Normal&sort=name&repo=testuser%2Ftest-repo',
    )

    // Act
    await page.reload()

    // Assert
    const panel = page.getByRole('dialog', { name: 'testuser/test-repo' })
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(cardsIn(page, 'Later')).toHaveText([
      'testuser/another-repo',
      'testuser/test-repo',
    ])
    await expect(search).toHaveValue('testuser')
    await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveText(
      'Normal priority',
    )
  })

  test('the command palette leads to the page, and a rejected token to signing in and back', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

    // Act
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByPlaceholder('Find a repository or command').fill('focus')
    await page.keyboard.press('Enter')

    // Assert
    await expect(page).toHaveURL('/focus')
    await expect(cardsIn(page, 'Later')).toHaveCount(4)
    await expect(
      page.getByText(
        '1 card on your boards is not here: GitHub did not return its repository.',
      ),
    ).toBeVisible()

    // Act
    await useGitHubScenario(page, 'token-rejected')
    await page.reload()
    await page.getByRole('link', { name: 'Sign in' }).click()

    // Assert
    await expect(page).toHaveURL('/login?next=/focus')
  })

  for (const { width, columnsBeside } of [
    { width: 1440, columnsBeside: [4] },
    { width: 1024, columnsBeside: [2, 2] },
    { width: 375, columnsBeside: [1, 1, 1, 1] },
  ]) {
    test(`stands in ${columnsBeside.length} row(s) at ${width}px, and nothing lies outside`, async ({
      page,
    }) => {
      // Arrange
      await page.setViewportSize({ width, height: 900 })

      // Act
      await page.goto('/focus')
      await expect(cardsIn(page, 'Later')).toHaveCount(4)

      // Assert
      const tops = await page
        .getByRole('region')
        .evaluateAll((columns) =>
          columns
            .filter((element) => element.querySelector('h2'))
            .map((element) => Math.round(element.getBoundingClientRect().top)),
        )
      const rows = [...new Set(tops)].map(
        (top) => tops.filter((other) => other === top).length,
      )
      expect(rows).toEqual(columnsBeside)
      const pageWidth = await page.locator('main').evaluate((main) => ({
        visible: main.clientWidth,
        content: main.scrollWidth,
      }))
      expect(pageWidth.content).toBe(pageWidth.visible)
      // The narrowest card holds its three controls in one line
      const controls = column(page, 'Later')
        .getByRole('listitem')
        .filter({ hasText: 'testuser/test-repo' })
      const middles = await Promise.all(
        [
          controls.getByRole('checkbox'),
          controls.getByRole('button', { name: /^Start/ }),
        ].map(async (control) => {
          const box = (await control.boundingBox())!
          return Math.round(box.y + box.height / 2)
        }),
      )
      expect(Math.abs(middles[0]! - middles[1]!)).toBeLessThanOrEqual(2)
    })
  }

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE_VIEWPORT, hasTouch: true })

    test('a finger scrolls the page over a card and drags the card by its handle', async ({
      page,
    }) => {
      // Arrange
      await giveStages({ [NSX_ID]: 'Waiting' })
      await page.goto('/focus')
      await expect(cardsIn(page, 'Waiting')).toHaveText(['laststance/nsx'])
      const main = page.locator('main')
      const readScrollTop = async (): Promise<number> =>
        main.evaluate((element) => element.scrollTop)
      const devTools = await page.context().newCDPSession(page)
      const moveFinger = async (
        from: { x: number; y: number },
        distanceY: number,
      ): Promise<void> => {
        await devTools.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [from],
        })
        for (let step = 1; step <= 10; step += 1) {
          await devTools.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: from.x, y: from.y + (distanceY * step) / 10 }],
          })
          await page.waitForTimeout(20)
        }
        await devTools.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        })
      }

      // Act: up over the name of the card
      const name = (await cardsIn(page, 'Waiting').boundingBox())!
      await moveFinger({ x: name.x + 40, y: name.y + 10 }, -150)

      // Assert: the page has moved and the card has not
      await expect.poll(readScrollTop).toBeGreaterThan(50)
      await expect(cardsIn(page, 'Waiting')).toHaveText(['laststance/nsx'])

      // Act: by the handle into Now, which stands above, once the page rests
      let restingAt = -1
      await expect
        .poll(async () => {
          const isResting = (await readScrollTop()) === restingAt
          restingAt = await readScrollTop()
          return isResting
        })
        .toBe(true)
      const handle = (await handleOf(page, 'laststance/nsx').boundingBox())!
      const now = (await column(page, 'Now').boundingBox())!
      const handleCenter = { x: handle.x + 16, y: handle.y + 16 }
      await moveFinger(handleCenter, now.y + now.height / 2 - handleCenter.y)

      // Assert
      await expect(cardsIn(page, 'Now')).toHaveText(['laststance/nsx'])
      await expect.poll(readStages).toEqual({ [NSX_ID]: 'Active' })
      // Not further down, as the page would go under this finger
      expect(await readScrollTop()).toBeLessThanOrEqual(restingAt)
    })

    test('Compare shows three side by side, and a fourth cannot be picked', async ({
      page,
    }) => {
      // Arrange
      await giveStages({ [NSX_ID]: 'Active' })
      await page.goto('/focus')
      const compare = (repository: string): Locator =>
        page.getByRole('checkbox', { name: `Compare ${repository}` })

      // Act
      await compare('laststance/nsx').tap()
      await compare('testuser/test-repo').tap()
      await compare('laststance/create-react-app-vite').tap()
      await expect(compare('testuser/another-repo')).toBeDisabled()
      await page.getByRole('button', { name: 'Compare', exact: true }).tap()

      // Assert: the values of the cards, one column for each
      const dialog = page.getByRole('dialog', { name: 'Compare repositories' })
      await expect(dialog.getByRole('columnheader')).toHaveText([
        /nsx$/,
        /test-repo$/,
        /create-react-app-vite$/,
      ])
      await expect(
        dialog.getByRole('cell').filter({ hasText: /issues? ·/ }),
      ).toHaveText(['0 issues · 2 PRs', '3 issues · 1 PR', '12 issues · 0 PRs'])
      await expect(dialog.getByRole('cell').first()).toHaveText('Active')
      const width = await dialog.evaluate((element) => ({
        visible: element.clientWidth,
        content: element.scrollWidth,
      }))
      expect(width.content).toBe(width.visible)
    })
  })
})
