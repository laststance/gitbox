/**
 * Pages Turned Off in the Settings E2E Tests (Issue #457)
 *
 * A page that is off has no link and says so by its address. The choice is
 * saved for the account, in the database of the shard.
 *
 * @see src/app/settings/PageSwitchList.tsx
 * @see src/lib/page-switches/load-page-switches.ts
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { BOARD_IDS, resetUserSettings } from '../helpers/db-query'
import { serverFetch } from '../helpers/server-fetch'

const linkTo = (page: Page, name: string): Locator =>
  page.locator('aside nav').getByRole('link', { name, exact: true })

const switchOf = (page: Page, name: string): Locator =>
  page.getByRole('switch', { name, exact: true })

/** Turns a page off or on in the settings, and waits for the sidebar. */
async function press(page: Page, name: string, isOn: boolean): Promise<void> {
  await switchOf(page, name).click()
  await expect(switchOf(page, name)).toBeChecked({ checked: isOn })
  await expect(linkTo(page, name)).toHaveCount(isOn ? 1 : 0)
}

test.describe('Pages turned off in the settings', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetUserSettings)
  test.afterAll(resetUserSettings)

  // Value: protects=a page the user does not use is gone from every place that leads to it, at once; fails_when=one place forgets to ask, or shows the change after a reload only; why_new=new setting; seam=the fixture user stands in for the real account; no_claim=links added later
  test('a page that is turned off loses its links without a reload', async ({
    page,
  }) => {
    // Arrange
    let documentCount = 0
    await page.goto('/settings')
    page.on('request', (request) => {
      if (request.isNavigationRequest()) documentCount += 1
    })
    await expect(linkTo(page, 'Focus Board')).toBeVisible()

    // Act
    await press(page, 'Focus Board', false)
    await press(page, 'Project Cockpit', false)
    await press(page, 'Repository Inbox', false)
    await press(page, 'Favorites', false)

    // Assert: the icon rail, and the command palette
    await expect(switchOf(page, 'Favorites')).toBeFocused()
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(linkTo(page, 'Vigil')).toBeVisible()
    await expect(linkTo(page, 'Focus Board')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByPlaceholder('Find a repository or command').fill('Go to')
    await expect(page.getByText('Go to Vigil')).toBeVisible()
    await expect(page.getByText('Go to Boards')).toBeVisible()
    for (const name of [
      'Go to Focus Board',
      'Go to Project Cockpit',
      'Go to Repository Inbox',
    ]) {
      await expect(page.getByText(name)).toHaveCount(0)
    }
    await page.keyboard.press('Escape')

    // Assert: the menu of a card, and the star of a board
    await linkTo(page, 'Boards').click()
    const board = page.getByTestId(`board-card-${BOARD_IDS.testBoard}`)
    await expect(board).toBeVisible()
    await expect(board.getByRole('button', { name: /favorites$/ })).toHaveCount(
      0,
    )
    await board.getByRole('link').click()
    await page
      .getByRole('button', { name: /^Open menu for laststance\// })
      .first()
      .click()
    await expect(
      page.getByRole('menuitem', { name: 'Open on GitHub' }),
    ).toBeVisible()
    await expect(
      page.getByRole('menuitem', { name: 'Open in Project Cockpit' }),
    ).toHaveCount(0)
    expect(documentCount).toBe(0)
  })

  // Value: protects=the choice belongs to the account: the server leaves the row out, in every browser; fails_when=the choice is kept in this browser, or taken away after the page has arrived; why_new=new setting; seam=two contexts of one browser with the same session; no_claim=another account
  test('the server leaves the row out, in a second browser too', async ({
    page,
    browser,
  }) => {
    // Arrange
    const hydrationErrors: string[] = []
    page.on('pageerror', (error) => hydrationErrors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' && /hydrat|#418/i.test(message.text())) {
        hydrationErrors.push(message.text())
      }
    })
    await page.goto('/settings')
    await press(page, 'Focus Board', false)

    // Act: the document as the server sends it
    const cookies = await page.context().cookies()
    const response = await serverFetch('/account', {
      headers: {
        cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
      },
    })
    const html = await response.text()

    // Assert
    expect(html).toContain('Project Cockpit')
    expect(html).not.toContain('Focus Board')
    await page.reload()
    await expect(switchOf(page, 'Focus Board')).not.toBeChecked()
    await expect(linkTo(page, 'Focus Board')).toHaveCount(0)
    expect(hydrationErrors).toEqual([])

    const secondBrowser = await browser.newContext({
      storageState: 'e2e/.auth/user.json',
    })
    const secondPage = await secondBrowser.newPage()
    await secondPage.goto('/inbox')
    await expect(linkTo(secondPage, 'Vigil')).toBeVisible()
    await expect(linkTo(secondPage, 'Focus Board')).toHaveCount(0)
    await secondBrowser.close()
  })

  // Value: protects=the address of a page that is off says so, and leads to its switch; fails_when=one of the five pages does not ask; why_new=new check in each page; seam=as above; no_claim=that nothing is loaded, see turned-off-pages.test.tsx
  test('the address of a page that is off says so', async ({ page }) => {
    // Arrange
    await page.goto('/settings')
    const pages = [
      { name: 'Repository Inbox', url: '/inbox', title: 'Repository Inbox' },
      { name: 'Focus Board', url: '/focus', title: 'Focus Board' },
      { name: 'Project Cockpit', url: '/cockpit', title: 'Project Cockpit' },
      { name: 'Vigil', url: '/vigil', title: 'Vigil' },
      { name: 'Favorites', url: '/boards/favorites', title: 'Favorite Boards' },
    ]
    for (const { name } of pages) await press(page, name, false)

    // Act and assert
    for (const { name, url, title } of pages) {
      await page.goto(url)
      await expect(
        page.getByRole('heading', { level: 1, name: title }),
      ).toBeVisible()
      await expect(
        page.getByText(`${name} is turned off. What you saved is kept.`),
      ).toBeVisible()
    }
    await page.getByRole('link', { name: 'Open Settings' }).click()
    await expect(page).toHaveURL(/\/settings$/)
  })

  // Value: protects=the boards stay the home of the app: only the row goes; fails_when=a way to them is taken away with it; why_new=Boards is the one page that cannot be off; seam=as above; no_claim=the end of a sign-in, whose address is not touched
  test('without its row, Boards is reached by every other way', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    await press(page, 'Boards', false)
    const expectBoards = async (): Promise<void> => {
      await expect(page).toHaveURL(/\/boards$/)
      await expect(
        page.getByTestId(`board-card-${BOARD_IDS.testBoard}`),
      ).toBeVisible()
      await expect(linkTo(page, 'Boards')).toHaveCount(0)
      await page.goto('/settings')
      await expect(switchOf(page, 'Boards')).not.toBeChecked()
    }

    // Act and assert: "Back to Boards"
    await page.getByRole('link', { name: 'Back to Boards' }).click()
    await expectBoards()
    // The logo
    await page.locator('aside').getByRole('link', { name: 'GitBox' }).click()
    await expectBoards()
    // G, then B
    await page.keyboard.press('g')
    await page.keyboard.press('b')
    await expectBoards()
    // The command palette
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByText('Go to Boards').click()
    await expectBoards()
  })

  // Value: protects=a page the router kept does not bring back what was turned off; fails_when=Back shows the page as it was, or a layout from before the change draws its old rows; why_new=the router keeps pages and layouts; seam=as above; no_claim=how long the router keeps them
  test('Back to a page that is off now says so, and no kept layout brings its row back', async ({
    page,
  }) => {
    // Arrange: Focus Board was open, and /account is ready from before
    await page.goto('/focus')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Focus Board' }),
    ).toBeVisible()
    await page.locator('aside a[href="/account"]').hover()
    await linkTo(page, 'Settings').click()
    await expect(switchOf(page, 'Focus Board')).toBeChecked()

    // Act
    await press(page, 'Focus Board', false)

    // Assert: another layout
    await page.locator('aside a[href="/account"]').click()
    await expect(page).toHaveURL(/\/account$/)
    await expect(linkTo(page, 'Vigil')).toBeVisible()
    await expect(linkTo(page, 'Focus Board')).toHaveCount(0)

    // Assert: Back, over the settings to Focus Board
    await page.goBack()
    await expect(switchOf(page, 'Focus Board')).not.toBeChecked()
    await page.goBack()
    await expect(page).toHaveURL(/\/focus$/)
    await expect(page.getByText('Focus Board is turned off.')).toBeVisible()
    await expect(linkTo(page, 'Focus Board')).toHaveCount(0)
  })

  // Value: protects=two tabs do not undo each other; fails_when=a save writes the pages it does not name; why_new=new write; seam=as above; no_claim=that the first tab shows it before its next load
  test('a page turned off in each of two tabs: both are off', async ({
    page,
  }) => {
    // Arrange: both know every page as on
    await page.goto('/settings')
    const otherTab = await page.context().newPage()
    await otherTab.goto('/settings')
    await expect(switchOf(otherTab, 'Favorites')).toBeChecked()

    // Act
    await press(page, 'Focus Board', false)
    await press(otherTab, 'Favorites', false)

    // Assert
    await expect(switchOf(otherTab, 'Focus Board')).not.toBeChecked()
    await page.reload()
    await expect(switchOf(page, 'Focus Board')).not.toBeChecked()
    await expect(switchOf(page, 'Favorites')).not.toBeChecked()
    await expect(switchOf(page, 'Vigil')).toBeChecked()
  })

  // Value: protects=a slow server does not hold the user on the settings; fails_when=the press is laid over the state with useOptimistic, whose transition makes every link wait for the answer; why_new=measured with a save held for 7 seconds; seam=the request is held on its way; no_claim=what a save without an answer shows, see PageSwitchList.test.tsx
  test('a link leads away while a save has no answer yet', async ({ page }) => {
    // Arrange
    await page.goto('/settings')
    let answer = (): void => {}
    const isAnswered = new Promise<void>((resolve) => {
      answer = resolve
    })
    await page.context().route('**/settings', async (route) => {
      if (route.request().method() === 'POST') await isAnswered
      await route.continue()
    })

    // Act
    await switchOf(page, 'Focus Board').click()
    await expect(switchOf(page, 'Focus Board')).not.toBeChecked()
    await linkTo(page, 'Boards').click()

    // Assert: before the answer
    await expect(page).toHaveURL(/\/boards$/)
    await expect(linkTo(page, 'Focus Board')).toBeVisible()

    // Act and assert: the answer counts on the other page too
    answer()
    await expect(linkTo(page, 'Focus Board')).toHaveCount(0)
  })

  // Value: protects=a page keeps its place in the order of the user while it is off, also when others are dragged past it; fails_when=a drop stores the links on the screen only, and the page comes back behind the one it follows by default; why_new=the order and the switches meet here; seam=as above, dragged with the keyboard; no_claim=none beyond protects
  test('a page that is on again stands where the user had put it', async ({
    page,
  }) => {
    // Arrange: Vigil is the first of all, and off
    const moveUp = async (name: string, steps: number): Promise<void> => {
      await linkTo(page, name).focus()
      await page.keyboard.press('Space')
      await expect(linkTo(page, name)).toHaveCSS('cursor', 'grabbing')
      // dnd-kit listens for the other keys from its next task on
      await page.evaluate(
        async () => new Promise((resolve) => setTimeout(resolve)),
      )
      const said = page.locator('body > [id^="DndLiveRegion"]')
      for (let step = 0; step < steps; step += 1) {
        const before = await said.textContent()
        await page.keyboard.press('ArrowUp')
        await expect(said).not.toHaveText(before ?? '')
      }
      await page.keyboard.press('Space')
      await expect(linkTo(page, name)).toHaveCSS('cursor', 'pointer')
    }
    await page.goto('/settings')
    await moveUp('Vigil', 3)
    await press(page, 'Vigil', false)

    // Act
    await moveUp('Boards', 3)
    await press(page, 'Vigil', true)

    // Assert
    await expect(page.locator('aside nav a')).toHaveText([
      'Vigil',
      'Boards',
      'Repository Inbox',
      'Focus Board',
      'Project Cockpit',
      'Favorites',
      'Settings',
      /MCP Server/,
    ])
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    // Value: protects=nobody locks themselves out: with every page off, the search and the settings are there and turn each one on again; fails_when=the sidebar breaks without a link, or the settings go with the pages; why_new=all six can be off; seam=as above; no_claim=iOS Safari
    test('with every page off the settings are still there and turn them on again', async ({
      page,
    }) => {
      // Arrange
      const names = [
        'Repository Inbox',
        'Focus Board',
        'Project Cockpit',
        'Vigil',
        'Boards',
        'Favorites',
      ]
      await page.goto('/settings')

      // Act
      for (const name of names) await press(page, name, false)

      // Assert
      await page.goto('/account')
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      const sidebar = page.locator('aside nav')
      await expect(
        sidebar.getByRole('button', { name: 'Search' }),
      ).toBeVisible()
      for (const name of names) {
        await expect(linkTo(page, name)).toHaveCount(0)
      }
      await linkTo(page, 'Settings').click()
      await expect(page).toHaveURL(/\/settings$/)
      for (const name of names) await press(page, name, true)
    })
  })
})
