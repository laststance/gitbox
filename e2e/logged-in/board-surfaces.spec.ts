/**
 * Board Surfaces E2E Tests
 *
 * Where things stand on the board list and on a board. A unit test cannot
 * measure this: happy-dom lays nothing out. Each test holds one edge, one
 * size or one position that was off by a few pixels, or gone, before the
 * review of 2026-12-23.
 */

import { expect, test, type Page } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  resetProjectInfoComments,
  STATUS_IDS,
} from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

/** Opens the test board and waits until its cards answer. */
async function openTestBoard(page: Page): Promise<void> {
  await page.goto(`/board/${BOARD_IDS.testBoard}`)
  await page.waitForLoadState('networkidle')
  await expect(
    page.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`),
  ).toBeVisible({ timeout: 15000 })
}

test.describe('Board surfaces', () => {
  // For up to 300 ms after a load React keeps the streamed copy of the page in
  // a hidden element, beside the page it has drawn already
  test.use({
    storageState: 'e2e/.auth/user.json',
    locateOnlyVisible: true,
  })

  test.beforeEach(async () => {
    await resetProjectInfoComments()
  })

  // Value: protects=the boards begin where the title of the page begins; fails_when=the list is indented again to make room for the drag handle; why_new=no test measured the list; seam=none; no_claim=the favorites, which have no handle
  test('the first board begins at the left edge of the page title', async ({
    page,
  }) => {
    // Act
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')
    const title = await page.getByTestId('boards-page-title').boundingBox()
    const firstBoard = await page
      .locator('[data-testid^="sortable-board-card-"]')
      .first()
      .boundingBox()

    // Assert
    expect(Math.round(firstBoard!.x)).toBe(Math.round(title!.x))
  })

  // Value: protects=the counts of the board list are read from the database: repositories, and those of each column; fails_when=one of the two queries is refused, and the list falls back to the day the board was made; why_new=the unit tests give the counts by hand; seam=none; no_claim=the last change, which other specs move
  test('a board of the list says how many repositories it holds, by column', async ({
    page,
  }) => {
    // Act
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')
    const board = page.getByTestId(`board-card-${BOARD_IDS.testBoard}`)

    // Assert
    await expect(board.getByText('5 repositories')).toBeVisible()
    await expect(board.getByText(/^Updated /)).toBeVisible()
    await expect(
      board
        .getByRole('list', { name: 'Repositories in each column' })
        .getByRole('listitem'),
    ).not.toHaveCount(0)
    await expect(
      page
        .getByTestId(`board-card-${BOARD_IDS.workProjects}`)
        .getByText('No repositories yet'),
    ).toBeVisible()
  })

  // Value: protects=the dots of a card's menu end where the text of the card ends, on the line of the owner; fails_when=the icon falls to the left edge of its button again; why_new=control-heights.spec.ts measures the button, which was in its place all along; seam=none; no_claim=none beyond protects
  test('the menu of a card stands at the end of its first line', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)

    // Act
    const { dotsEndPx, textEndPx, dotsMiddlePx, ownerMiddlePx } =
      await card.evaluate((element) => {
        const rectOf = (selector: string): DOMRect =>
          element.querySelector(selector)!.getBoundingClientRect()
        const dots = rectOf('[data-testid^="overflow-menu-trigger-"] svg')
        const owner = rectOf('[data-testid="repo-name"] > span')
        const paddedBox = element.querySelector('[data-repo-card-id] > div')!
        return {
          dotsEndPx: Math.round(dots.right),
          textEndPx: Math.round(
            paddedBox.getBoundingClientRect().right -
              Number.parseFloat(getComputedStyle(paddedBox).paddingRight),
          ),
          dotsMiddlePx: Math.round(dots.top + dots.height / 2),
          ownerMiddlePx: Math.round(owner.top + owner.height / 2),
        }
      })

    // Assert
    expect(dotsEndPx).toBe(textEndPx)
    expect(Math.abs(dotsMiddlePx - ownerMiddlePx)).toBeLessThanOrEqual(1)
  })

  // Value: protects=a column's color and its menu stand over the edges of its cards; fails_when=the header of the column is inset on one side only, as it was; why_new=the eye sees 7px between two menus, and no test measured them; seam=none; no_claim=none beyond protects
  test('the header of a column begins and ends where its cards do', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)

    // Act
    const edges = await page
      .getByTestId(`status-column-${STATUS_IDS.pending}`)
      .evaluate((column) => {
        const rectOf = (selector: string): DOMRect =>
          column.querySelector(selector)!.getBoundingClientRect()
        const card = rectOf('[data-repo-card-id]')
        const color = column
          .querySelector('h2')!
          .previousElementSibling!.getBoundingClientRect()
        const menu = rectOf('[aria-label="Column options"] svg')
        return {
          colorBeforeCardPx: Math.round(color.left - card.left),
          menuAfterCardPx: Math.round(menu.right - card.right),
        }
      })

    // Assert
    expect(edges).toEqual({ colorBeforeCardPx: 0, menuAfterCardPx: 0 })
  })

  // Value: protects=the name of a column stays in sight while its cards scroll, for a column without cards too; fails_when=the header scrolls away, or only as far as its own cards reach; why_new=a column of sixty cards is seventeen screens high; seam=none; no_claim=a second row of columns
  test('the names of the columns stay at the top while the board scrolls', async ({
    page,
  }) => {
    // Arrange: a window lower than the cards, and wide enough for all columns
    await page.setViewportSize({ width: 1800, height: 320 })
    await openTestBoard(page)
    const pendingName = page
      .getByTestId(`status-column-${STATUS_IDS.pending}`)
      .getByRole('heading', { level: 2 })
    const lastColumnName = page
      .locator('[data-testid^="status-column-"]')
      .last()
      .getByRole('heading', { level: 2 })

    // Act
    await page.mouse.move(700, 250)
    await page.mouse.wheel(0, 150)
    await expect(
      page.getByTestId(`repo-card-${CARD_IDS.card1}`).getByTestId('repo-name'),
    ).not.toBeInViewport()

    // Assert
    await expect(pendingName).toBeInViewport({ ratio: 1 })
    await expect(lastColumnName).toBeInViewport({ ratio: 1 })
  })

  // Value: protects=the keyboard never lands on a control nobody can see; fails_when=the browser scrolls a control only as far as the top edge, where the name of the column covers it; why_new=the name did not stay there before; seam=none; no_claim=a name on more than three lines
  test('going back with Shift+Tab, no control hides behind the name of its column', async ({
    page,
  }) => {
    // Arrange: scrolled to the end of a window lower than the cards
    await page.setViewportSize({ width: 1800, height: 360 })
    await openTestBoard(page)
    const planning = page.getByTestId(`status-column-${STATUS_IDS.planning}`)
    await planning.locator('[data-column-add-repo]').focus()

    // Act: through all the cards of the column
    const covered: string[] = []
    let stops = 0
    for (let press = 0; press < 20; press += 1) {
      await page.keyboard.press('Shift+Tab')
      const stop = await page.evaluate(() => {
        const control = document.activeElement
        const column = control?.closest('[data-testid^="status-column-"]')
        if (!control?.closest('[data-testid="column-cards"]') || !column) {
          return null
        }
        const name = column.querySelector('[aria-label^="Drag to reorder"]')!
        return {
          label: control.getAttribute('aria-label') ?? control.textContent,
          isCovered:
            control.getBoundingClientRect().top + 1 <
            name.getBoundingClientRect().bottom,
        }
      })
      if (stop === null) break
      stops += 1
      if (stop.isCovered) covered.push(stop.label ?? '')
    }

    // Assert
    expect(stops).toBeGreaterThan(5)
    expect(covered).toEqual([])
  })

  // Value: protects=Compact Mode shows more cards, at once and after a reload; fails_when=the switch is stored and nothing reads it, as it was; why_new=settings.spec.ts looks for the switch only; seam=none; no_claim=how much more
  test('Compact Mode makes the cards lower, also after a reload', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const ordinaryHeight = (await card.boundingBox())!.height

    // Act
    await page.goto('/settings')
    await page.waitForLoadState('networkidle')
    await page.getByRole('switch', { name: 'Compact Mode' }).click()
    await expect(page.locator('html')).toHaveAttribute(
      'data-density',
      'compact',
    )
    // The storage middleware writes the choice after a short wait
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem('gitbox-state')),
      )
      .toContain('"compactMode":true')
    await openTestBoard(page)

    // Assert
    expect((await card.boundingBox())!.height).toBeLessThan(ordinaryHeight - 8)
  })

  // Value: protects=the keyboard goes on from the button that led to Board Settings; fails_when=the focus falls on the page, because the menu item that opened the dialog is gone; why_new=the dialog opened from a button of its own before; seam=none; no_claim=other dialogs
  test('the focus is on Board options after Board Settings closes', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await openBoardSettings(page)
    await expect(page.getByRole('dialog')).toBeVisible()

    // Act
    await page.keyboard.press('Escape')

    // Assert
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Board options' }),
    ).toBeFocused()
  })
})
