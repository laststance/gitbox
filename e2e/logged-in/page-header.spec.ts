/**
 * Page Header E2E Tests (Issue #369)
 *
 * Every page beside the sidebar begins with the same header: the title at one
 * place in one size, one line under it, what the page offers at the end. The
 * skeletons have the shape of their pages, so nothing moves when a page is
 * there.
 *
 * Only a browser lays a page out, so these tests measure it.
 *
 * @see src/components/Layout/PageHeader.tsx
 */

import { expect, test, type Page } from '../fixtures/coverage'
import {
  BOARD_IDS,
  createServiceRoleSupabaseClient,
  resetBoardSettings,
  STATUS_IDS,
} from '../helpers/db-query'

/** Every page with the header, by the title it shows. */
const PAGES = [
  { url: '/boards', title: 'My Boards' },
  { url: '/boards/favorites', title: 'Favorite Boards' },
  { url: '/boards/new', title: 'Create New Board' },
  { url: '/settings', title: 'Settings' },
  { url: '/account', title: 'Account' },
  { url: '/inbox', title: 'Repository Inbox' },
  { url: '/focus', title: 'Focus Board' },
  { url: '/cockpit', title: 'Project Cockpit' },
  { url: '/vigil', title: 'Vigil' },
]

/**
 * Opens a page and measures its title.
 * @param page - The page of the test.
 * @param url - The page to open.
 * @returns Where the title begins, in whole pixels, and its size.
 */
async function measureTitle(
  page: Page,
  url: string,
): Promise<{ text: string; x: number; y: number; fontSize: string }> {
  await page.goto(url)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible()
  // Found and measured in one go: the page can take the place of its skeleton
  // at any moment, and a title that has left measures 0
  return main.evaluate((region) => {
    const heading = [...region.querySelectorAll('h1')].find((title) =>
      title.checkVisibility(),
    )
    if (!heading) throw new Error('The page has no visible title')
    const box = heading.getBoundingClientRect()
    return {
      text: heading.textContent ?? '',
      x: Math.round(box.x),
      y: Math.round(box.y),
      fontSize: getComputedStyle(heading).fontSize,
    }
  })
}

test.describe('Page header', () => {
  test.afterEach(async () => {
    await resetBoardSettings()
  })

  test.use({ storageState: 'e2e/.auth/user.json' })

  // Value: protects=the title stays where it is from page to page, a board included; fails_when=a page centers its content, or gets a title size or a padding of its own: they began at five x positions and three y positions; why_new=no test measured a title; seam=none; no_claim=what stands beside the title
  test('every title begins where the title of a board begins, in the same size, on a wide window', async ({
    page,
  }) => {
    // Arrange: 256px of sidebar and 24px of padding
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(
      await measureTitle(page, `/board/${BOARD_IDS.testBoard}`),
    ).toMatchObject({ x: 280, y: 16, fontSize: '24px' })

    for (const { url, title } of PAGES) {
      // Act & Assert
      expect(await measureTitle(page, url), url).toEqual({
        text: title,
        x: 280,
        y: 16,
        fontSize: '24px',
      })
    }
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    // Value: protects=on a phone too all pages begin alike, and none is wider than the screen; fails_when=a header does not give way to its action, or a page has a padding of its own; why_new=as above; seam=none; no_claim=whether a board scrolls sideways, which its columns may
    test('every title begins 16px beside the rail, that of a board and its first column too, and no page scrolls sideways', async ({
      page,
    }) => {
      // Act & Assert: a board has a header of its own
      expect(
        await measureTitle(page, `/board/${BOARD_IDS.testBoard}`),
      ).toMatchObject({ x: 80, y: 16, fontSize: '20px' })
      const firstColumn = page.getByTestId(
        `sortable-column-${STATUS_IDS.pending}`,
      )
      expect((await firstColumn.boundingBox())!.x).toBe(80)

      for (const { url, title } of PAGES) {
        // Act
        const measured = await measureTitle(page, url)
        const hiddenWidthPx = await page
          .getByRole('main')
          .evaluate((main) => main.scrollWidth - main.clientWidth)

        // Assert
        expect(measured, url).toEqual({
          text: title,
          x: 80,
          y: 16,
          fontSize: '20px',
        })
        expect(hiddenWidthPx, url).toBe(0)
      }
    })
  })

  // Value: protects=the columns do not jump when a board replaces its skeleton; fails_when=the skeleton has a header or a frame of its own: its header was 24px lower than that of a board, and on a phone it had no second row, or a board that hides its subtitle has a lower header; why_new=issue #480, only the list of the boards was measured; seam=the answer of the server is held; no_claim=the width of the columns, which depends on their number
  for (const { width, showSubtitle, board } of [
    { width: 1280, showSubtitle: true, board: 'a board' },
    { width: 390, showSubtitle: true, board: 'a board' },
    { width: 1280, showSubtitle: false, board: 'a board without subtitle' },
    { width: 390, showSubtitle: false, board: 'a board without subtitle' },
  ])
    test(`the first column of ${board} stands where its skeleton stood at ${width}px`, async ({
      page,
    }) => {
      // Arrange: only the answer to the click is held
      const { error } = await createServiceRoleSupabaseClient()
        .from('board')
        .update({ settings: { showSubtitle } })
        .eq('id', BOARD_IDS.testBoard)
      expect(error).toBeNull()
      await page.setViewportSize({ width, height: 800 })
      const address = new RegExp(`/board/${BOARD_IDS.testBoard}\\?_rsc=`)
      const skeletonLoaded = page.waitForResponse((response) => {
        const headers = response.request().headers()
        return (
          address.test(response.url()) &&
          headers['next-router-prefetch'] !== undefined &&
          headers['next-router-segment-prefetch'] === undefined
        )
      })
      await page.goto('/boards')
      const card = page.getByTestId(`board-card-${BOARD_IDS.testBoard}`)
      await expect(card).toBeVisible()
      await (await skeletonLoaded).finished()
      const { promise: boardReleased, resolve: releaseBoard } =
        Promise.withResolvers<void>()
      await page.context().route(address, async (route) => {
        if (route.request().headers()['next-router-prefetch'] === undefined) {
          await boardReleased
        }
        await route.continue()
      })

      // Act
      await card.getByRole('link').first().click()
      const skeleton = page.getByTestId('column-skeleton').first()
      await expect(skeleton).toBeVisible()
      const before = (await skeleton.boundingBox())!
      releaseBoard()
      const column = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
      await expect(column).toBeVisible()
      await expect(page.getByTestId('column-skeleton')).toHaveCount(0)

      // Assert
      const { x, y } = (await column.boundingBox())!
      expect({ x, y }).toEqual({ x: before.x, y: before.y })
    })

  // Value: protects=the boards do not jump when they replace their skeleton; fails_when=the skeleton has a grid, a padding or a header of its own, as it had (gaps of 16px for 24px); why_new=no test looked at the skeleton; seam=the answer of the server is held; no_claim=the height of a card, which depends on its columns
  test('the first board stands where its skeleton stood', async ({ page }) => {
    // Arrange: the skeleton is asked for ahead of a click, in the second of
    // two requests of the link. A click before it is there shows none: the
    // router then waits for the answer to the click, which this test holds
    const skeletonLoaded = page.waitForResponse((response) => {
      const headers = response.request().headers()
      return (
        /\/boards\?_rsc=/.test(response.url()) &&
        headers['next-router-prefetch'] !== undefined &&
        headers['next-router-segment-prefetch'] === undefined
      )
    })
    await page.goto('/settings')
    await expect(
      page.getByRole('switch', { name: 'Compact Mode' }),
    ).toBeVisible()
    await (await skeletonLoaded).finished()
    // Only the answer to the click itself is held, which brings the boards
    let releaseBoards = (): void => {}
    const boardsReleased = new Promise<void>((resolve) => {
      releaseBoards = resolve
    })
    await page.context().route(/\/boards\?_rsc=/, async (route) => {
      if (route.request().headers()['next-router-prefetch'] === undefined) {
        await boardsReleased
      }
      await route.continue()
    })

    // Act
    await page.locator('aside a[href="/boards"]').last().click()
    const skeleton = page.getByTestId('board-card-skeletons').locator('> div')
    await expect(skeleton).toHaveCount(6)
    const first = await skeleton.nth(0).boundingBox()
    const second = await skeleton.nth(1).boundingBox()
    releaseBoards()
    const boards = page.locator(
      '[data-testid^="board-card-"][class*="bg-card"]',
    )
    await expect(boards.first()).toBeVisible()
    await expect(page.getByTestId('board-card-skeletons')).toHaveCount(0)

    // Assert
    const measure = async (index: number) => {
      const { x, y, width } = (await boards.nth(index).boundingBox())!
      return { x, y, width }
    }
    expect(await measure(0)).toEqual({
      x: first!.x,
      y: first!.y,
      width: first!.width,
    })
    expect(await measure(1)).toEqual({
      x: second!.x,
      y: second!.y,
      width: second!.width,
    })
  })

  // Value: protects=the headings of Account look alike and a date is written one way in the whole app; fails_when=a heading gets an icon again, or the day of the account is spelled out (January 5, 2026) beside "Jan 5, 2024" on the boards; why_new=the test of the sections reads their names only; seam=none; no_claim=none beyond protects
  test('the headings of Account have no icon, and its date is short', async ({
    page,
  }) => {
    // Act
    await page.goto('/account')
    const headings = page.getByRole('main').getByRole('heading', { level: 2 })

    // Assert
    await expect(headings).toHaveCount(4)
    await expect(headings.locator('svg')).toHaveCount(0)
    await expect(page.getByText(/^Linked since/)).toHaveText(
      /^Linked since [A-Z][a-z]{2} \d{1,2}, \d{4}$/,
    )
  })
})
