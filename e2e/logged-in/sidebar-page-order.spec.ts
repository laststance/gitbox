/**
 * Order of the Page Links in the Sidebar E2E Tests (Issue #456)
 *
 * The page links are dragged into an order of the user's own, with a mouse, a
 * finger and the keyboard, and are still links: a click opens the page and a
 * drag does not.
 *
 * The mouse, the finger and the keys are real ones. The finger is sent through
 * the DevTools protocol, because Playwright has no finger that moves.
 *
 * @see src/components/Sidebar/SidebarPages.tsx
 * @see src/app/theme-init-script.ts
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { BOARD_IDS } from '../helpers/db-query'
import { boxAtRest } from '../helpers/slip-and-rest'

const DEFAULT_ORDER = [
  '/inbox',
  '/focus',
  '/cockpit',
  '/vigil',
  '/boards',
  '/boards/favorites',
]
const BOARDS_FIRST = [
  '/boards',
  '/inbox',
  '/focus',
  '/cockpit',
  '/vigil',
  '/boards/favorites',
]

/** More than the 200ms a finger rests before a row is picked up. */
const REST_MS = 300

const linkTo = (page: Page, href: string): Locator =>
  page.locator(`aside nav a[href="${href}"]`)

/**
 * The page links as they are drawn, from top to bottom. By their place on the
 * screen: before React has taken over it is not the one in the document.
 */
const readOrder = async (page: Page): Promise<string[]> =>
  page.evaluate((hrefs) => {
    const links = [...document.querySelectorAll('aside nav a')]
    return links
      .map((link) => ({
        href: link.getAttribute('href') ?? '',
        top: link.getBoundingClientRect().top,
      }))
      .filter(({ href }) => hrefs.includes(href))
      .sort((first, second) => first.top - second.top)
      .map(({ href }) => href)
  }, DEFAULT_ORDER)

/** Presses the mouse on Boards and moves it over Repository Inbox. */
async function liftBoardsOverInbox(page: Page): Promise<void> {
  const from = await boxAtRest(linkTo(page, '/boards'))
  const to = await boxAtRest(linkTo(page, '/inbox'))
  const x = from.x + 30
  await page.mouse.move(x, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, to.y + to.height / 2, { steps: 12 })
  // It stands where it would be dropped
  await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
}

/** Listens for what React says when the server drew something else. */
function collectHydrationErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydrat|#418/i.test(message.text())) {
      errors.push(message.text())
    }
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

test.describe('Order of the page links in the sidebar', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  // Value: protects=the order the user made is there on every page and after a reload; fails_when=a drop is not stored, a layout draws its own order, or the server's markup is thrown away for it; why_new=new drag; seam=none; no_claim=another browser, which has an order of its own
  test('a link dragged with the mouse stays where it was dropped, on every page and after a reload', async ({
    page,
  }) => {
    // Arrange
    const hydrationErrors = collectHydrationErrors(page)
    await page.goto('/settings')
    await expect.poll(() => readOrder(page)).toEqual(DEFAULT_ORDER)

    // Act
    await liftBoardsOverInbox(page)
    await page.mouse.up()

    // Assert: Search stays first
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    await expect(
      page.locator('aside nav').locator('a, button').first(),
    ).toHaveText(/^Search/)
    await page.reload()
    await expect(linkTo(page, '/boards')).toBeVisible()
    expect(await readOrder(page)).toEqual(BOARDS_FIRST)
    for (const url of [
      '/inbox',
      '/focus',
      '/cockpit',
      '/vigil',
      '/boards',
      `/board/${BOARD_IDS.testBoard}`,
      '/account',
    ]) {
      await page.goto(url)
      await expect(linkTo(page, '/boards')).toBeVisible()
      expect(await readOrder(page), url).toEqual(BOARDS_FIRST)
    }
    expect(hydrationErrors).toEqual([])
  })

  // Value: protects=the links do not jump on a reload; fails_when=the order is drawn by React alone, after the first paint; why_new=the server knows no order; seam=no script file of the app is loaded; no_claim=the paint itself, only what there is to paint
  test('the order is there before any script of the app has run', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    await liftBoardsOverInbox(page)
    await page.mouse.up()
    // The storage middleware writes 300ms after a change
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('gitbox-state')))
      .toContain('sidebarPageOrder')
    let blockedCount = 0
    await page.context().route(/\/_next\/static\/.*\.js/, async (route) => {
      blockedCount += 1
      await route.abort()
    })

    // Act
    await page.reload({ waitUntil: 'domcontentloaded' })

    // Assert
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    expect(blockedCount).toBeGreaterThan(0)
  })

  // Value: protects=a link is still a link, and a drag is no click: no page opens and no bar runs at the top; fails_when=the click at the end of a drag reaches the router or the bar; why_new=the row under the pointer moves with it; seam=none; no_claim=how long a press may last
  test('a click opens the page, and a drag opens none, dropped or cancelled', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    // Not by a locator, which leaves out what has no size: the box of the bar
    const isBarThere = async (): Promise<boolean> =>
      page.evaluate(() => document.querySelector('#nprogress') !== null)

    // Act and assert: dropped
    await liftBoardsOverInbox(page)
    await page.mouse.up()
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    expect(await isBarThere()).toBe(false)

    // Act and assert: put back with Escape while the button is down
    const from = await boxAtRest(linkTo(page, '/boards'))
    await page.mouse.move(from.x + 30, from.y + 18)
    await page.mouse.down()
    await page.mouse.move(from.x + 30, from.y + 60, { steps: 6 })
    await page.keyboard.press('Escape')
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    // Longer than dnd-kit itself keeps a click away
    await page.waitForTimeout(150)
    await page.mouse.move(from.x + 30, from.y + 18)
    await page.mouse.up()
    // A page that opened late would show by now
    await page.waitForTimeout(500)
    await expect(page).toHaveURL(/\/settings$/)
    expect(await isBarThere()).toBe(false)

    // Act and assert: with a held key it opens beside this page
    const opened = page.context().waitForEvent('page')
    await linkTo(page, '/focus').click({ modifiers: ['ControlOrMeta'] })
    const beside = await opened
    await expect(beside).toHaveURL(/\/focus$/)
    await beside.close()
    await expect(page).toHaveURL(/\/settings$/)

    // Act and assert: a plain click
    await linkTo(page, '/inbox').click()
    await expect(page).toHaveURL(/\/inbox$/)
  })

  // Value: protects=who uses the keyboard can order the links and does not lose the place; fails_when=Enter lifts a link in place of opening it, a key drops it that should not, or the focus is lost with the move; why_new=new drag; seam=none; no_claim=what a screen reader makes of it
  test('Space lifts a link, the arrow keys move it, and Enter at rest opens it', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    const boards = linkTo(page, '/boards')
    const said = page.locator('body > [id^="DndLiveRegion"]')
    /** dnd-kit listens for the keys of a drag in a task of its own. */
    const lift = async (): Promise<void> => {
      await boards.focus()
      await page.keyboard.press('Space')
      await expect(boards).toHaveCSS('cursor', 'grabbing')
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
    }

    // Act and assert: Escape and Tab put it back
    for (const key of ['Escape', 'Tab']) {
      await lift()
      await page.keyboard.press('ArrowUp')
      await expect(said).toHaveText('Boards is at place 4 of 6.')
      await page.keyboard.press(key)
      await expect.poll(() => readOrder(page), key).toEqual(DEFAULT_ORDER)
      await expect(boards).toBeFocused()
    }

    // Act and assert: dropped, and the focus is on it
    await lift()
    for (const place of [4, 3, 2, 1]) {
      await page.keyboard.press('ArrowUp')
      await expect(said).toHaveText(`Boards is at place ${place} of 6.`)
    }
    await page.keyboard.press('Space')
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    await expect(boards).toBeFocused()
    await expect(page).toHaveURL(/\/settings$/)

    // Act and assert: down again. The row itself is moved in the document
    await lift()
    for (const place of [2, 3, 4]) {
      await page.keyboard.press('ArrowDown')
      await expect(said).toHaveText(`Boards is at place ${place} of 6.`)
    }
    await page.keyboard.press('Space')
    await expect
      .poll(() => readOrder(page))
      .toEqual([
        '/inbox',
        '/focus',
        '/cockpit',
        '/boards',
        '/vigil',
        '/boards/favorites',
      ])
    await expect(boards).toBeFocused()

    // Act and assert: at rest
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/boards$/)
  })

  // Value: protects=who goes on with something else while a link is lifted stays there, and what they type is typed; fails_when=the drag goes on and a space drops the link, or the focus is taken back to it; why_new=dnd-kit takes the focus back after a drag by keyboard; seam=none; no_claim=none beyond protects
  test('a click into a field ends a drag by keyboard and keeps the focus there', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/inbox')
    const field = page.getByRole('searchbox').first()
    await expect(field).toBeVisible()
    const boards = linkTo(page, '/boards')
    await boards.focus()
    await page.keyboard.press('Space')
    await expect(boards).toHaveCSS('cursor', 'grabbing')
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
    await page.keyboard.press('ArrowUp')

    // Act
    await field.click()
    await expect(boards).toHaveCSS('cursor', 'pointer')
    await page.keyboard.type('git box', { delay: 30 })

    // Assert
    await expect(field).toHaveValue('git box')
    await expect(field).toBeFocused()
    expect(await readOrder(page)).toEqual(DEFAULT_ORDER)
  })

  // Value: protects=the icons of the rail can be ordered too; fails_when=the tooltip of the rail takes the press, or names another page beside the icon that is dragged; why_new=new drag; seam=none; no_claim=none beyond protects
  test('an icon of the rail is dragged like a row', async ({ page }) => {
    // Arrange
    await page.goto('/settings')
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(
      page.getByRole('button', { name: 'Expand sidebar' }),
    ).toBeVisible()

    // Act: a quick hand, which is on another icon when the lift begins and again
    // before the dragged one follows
    const from = await boxAtRest(linkTo(page, '/boards'))
    const between = await boxAtRest(linkTo(page, '/focus'))
    const to = await boxAtRest(linkTo(page, '/inbox'))
    const x = from.x + 20
    const otherNamesShown = async (): Promise<string[]> => {
      // Longer than a tooltip takes to open, and the rows stand still again
      await page.waitForTimeout(500)
      const names = await page.getByRole('tooltip').allTextContents()
      return names.filter((name) => name !== 'Boards')
    }
    // Radix ignores a move while the pointer is on its way out of the icon
    // before. A hand moves on, a single jump of this mouse came too early
    await expect(async () => {
      await page.mouse.move(x, from.y + 17)
      await page.mouse.move(x, from.y + 18)
      await expect(page.getByRole('tooltip')).toHaveText('Boards', {
        timeout: 1000,
      })
    }).toPass()
    await page.mouse.down()
    // The press closes the name of the icon itself
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await page.mouse.move(x, between.y + 18)
    await expect(linkTo(page, '/boards')).toHaveCSS('cursor', 'grabbing')
    expect(await otherNamesShown()).toEqual([])
    await page.mouse.move(x, to.y + 18)
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    expect(await otherNamesShown()).toEqual([])
    await page.mouse.up()

    // Assert
    await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
    await expect(page).toHaveURL(/\/settings$/)
    expect(await otherNamesShown()).toEqual([])
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    // Value: protects=a finger that rests picks a link up, and the sidebar over the page stays open for the next one; fails_when=the finger scrolls, opens the page, or the click at the end closes the sidebar; why_new=new drag; seam=the finger comes through the DevTools protocol; no_claim=iOS Safari
    test('a finger that rests on a link moves it, and the sidebar stays open', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/settings')
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      await expect(page.getByTestId('sidebar-backdrop')).toBeVisible()
      const from = await boxAtRest(linkTo(page, '/boards'))
      const to = await boxAtRest(linkTo(page, '/inbox'))
      const finger = await page.context().newCDPSession(page)
      const touch = async (type: string, y?: number): Promise<void> => {
        await finger.send('Input.dispatchTouchEvent', {
          type: type as 'touchStart',
          touchPoints: y === undefined ? [] : [{ x: from.x + 40, y }],
        })
      }
      const start = Math.round(from.y + from.height / 2)
      const end = Math.round(to.y + to.height / 2)

      // Act
      await touch('touchStart', start)
      await page.waitForTimeout(REST_MS)
      for (let step = 1; step <= 10; step += 1) {
        await touch('touchMove', start + ((end - start) * step) / 10)
      }
      await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
      await touch('touchEnd')

      // Assert
      await expect.poll(() => readOrder(page)).toEqual(BOARDS_FIRST)
      await expect(page.getByTestId('sidebar-backdrop')).toBeVisible()
      await expect(page).toHaveURL(/\/settings$/)

      // Act and assert: a tap opens the page and closes the sidebar
      await linkTo(page, '/boards').tap()
      await expect(page).toHaveURL(/\/boards$/)
      await expect(page.getByTestId('sidebar-backdrop')).toHaveCount(0)
    })

    // Value: protects=one Escape does one thing: it puts the link back, and the next one closes the sidebar; fails_when=the sidebar closes under a link that is being moved; why_new=both listen for Escape on the document; seam=none; no_claim=none beyond protects
    test('Escape puts a lifted link back and leaves the sidebar open', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/settings')
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      const boards = linkTo(page, '/boards')
      await boards.focus()
      await page.keyboard.press('Space')
      await expect(boards).toHaveCSS('cursor', 'grabbing')
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
      await page.keyboard.press('ArrowUp')

      // Act and assert
      await page.keyboard.press('Escape')
      await expect.poll(() => readOrder(page)).toEqual(DEFAULT_ORDER)
      await expect(boards).toHaveCSS('cursor', 'pointer')
      await expect(page.getByTestId('sidebar-backdrop')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('sidebar-backdrop')).toHaveCount(0)
    })
  })
})
