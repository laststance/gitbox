/**
 * What the design critique of 2026-12-23 found on cards, menus and the header
 * of a column (issue #369), measured in a browser.
 *
 * @see src/components/Board/StatusColumn.tsx
 * @see src/components/ui/dropdown-menu.tsx
 * @see src/styles/globals.css
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  STATUS_IDS,
  resetProjectInfoComments,
  resetStatusListPositions,
} from '../helpers/db-query'

test.describe('Cards, menus and the column header', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async () => {
    await resetProjectInfoComments()
  })

  test('the handle of a column is a button of its own, seen over the header and on focus, and the mouse drags with it', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const lane = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
    const header = lane.getByTestId('column-header')
    const handle = header.getByRole('button', {
      name: /^Drag to reorder Pending column/,
    })
    await page.mouse.move(0, 0)
    await expect(handle).toHaveCSS('opacity', '0')

    // Act and assert: it shows for the mouse and for the keyboard
    await header.hover()
    await expect(handle).toHaveCSS('opacity', '1')
    await page.mouse.move(0, 0)
    await expect(handle).toHaveCSS('opacity', '0')
    await header.getByRole('button', { name: 'Column options' }).focus()
    await page.keyboard.press('Shift+Tab')
    await expect(handle).toBeFocused()
    await expect(handle).toHaveCSS('opacity', '1')

    // Name, count and menu stand beside it, not inside a button
    expect(
      await header
        .locator('h2, [data-testid="column-options-trigger"]')
        .evaluateAll(
          (parts) =>
            parts.filter((part) =>
              part.parentElement?.closest('button, [role="button"]'),
            ).length,
        ),
    ).toBe(0)

    // Pressed and moved, it lifts the column
    const place = (await handle.boundingBox())!
    await page.mouse.move(place.x + 8, place.y + 12)
    await page.mouse.down()
    await page.mouse.move(place.x + 40, place.y + 30, { steps: 5 })
    await expect(lane).toHaveCSS('opacity', '0.5')
    await page.keyboard.press('Escape')
    await expect(lane).toHaveCSS('opacity', '1')
    await page.mouse.up()
    await resetStatusListPositions()
  })

  // Value: protects=a screen reader offers what stands on a card: the title, the menu, Comment, Note; fails_when=the card has the role of a button, which dnd-kit gives it, because what stands inside a button may be left out; why_new=issue #486, found with axe; seam=none; no_claim=what a screen reader says
  test('a card holds its controls as a group, not as a button', async ({
    page,
  }) => {
    await openTestBoard(page)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)

    await expect(card).toHaveRole('group')
    await expect(card.getByRole('button', { name: 'Open note' })).toBeVisible()
  })

  test('the gap between a control and its focus ring has the color of the page in the theme Dark, not white', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark'
      document.documentElement.classList.add('dark')
    })
    const comment = page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByTestId('comment-display')

    // Act
    await comment.focus()

    // Assert: the first shadow of a ring is the gap
    const gapColor = (): Promise<string> =>
      comment.evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--tw-ring-offset-color'),
      )
    const pageColor = await page
      .locator('body')
      .evaluate((body) =>
        getComputedStyle(body).getPropertyValue('--background'),
      )
    expect(await gapColor()).toBe(pageColor)
    await expect(comment).not.toHaveCSS('box-shadow', /rgb\(255, 255, 255\)/)
    // The card itself has no gap: it stands on a column here and on the page
    // on a board without columns
    const card = page.locator(`[data-repo-card-id="${CARD_IDS.card1}"]`)
    await expect(card).not.toHaveCSS('box-shadow', /rgb\(255, 255, 255\)/)
  })

  test('the description of a card has lines of 20px', async ({ page }) => {
    // Arrange & Act
    await openTestBoard(page)

    // Assert
    await expect(
      page
        .getByTestId(`repo-card-${CARD_IDS.card1}`)
        .getByText('A test repository for GitBox'),
    ).toHaveCSS('line-height', '20px')
  })

  test.describe('with a finger', () => {
    // isMobile makes the pointer coarse
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })

    test('every item of a menu is at least 44px high, those of a submenu too, and the handle of a column shows', async ({
      page,
    }) => {
      // Arrange
      await openTestBoard(page)
      expect(
        await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
      ).toBe(true)
      const items = page
        .getByRole('menuitem')
        .or(page.getByRole('menuitemradio'))
      const lowestItem = async (): Promise<number> =>
        Math.min(
          ...(await items.evaluateAll((elements) =>
            elements.map((element) => element.getBoundingClientRect().height),
          )),
        )

      // Act and assert: a menu grows from 95% when it opens, so ask again
      await page.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).tap()
      await expect.poll(async () => items.count()).toBeGreaterThan(4)
      await expect.poll(lowestItem).toBeGreaterThanOrEqual(44)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)

      // A menu with a submenu
      await page
        .getByTestId(`repo-card-${CARD_IDS.card1}`)
        .getByTestId('comment-actions-trigger')
        .tap()
      await page.getByRole('menuitem', { name: 'Color' }).tap()
      await expect(page.getByRole('menu')).toHaveCount(2)
      await expect.poll(async () => items.count()).toBeGreaterThan(8)
      await expect.poll(lowestItem).toBeGreaterThanOrEqual(44)

      // Eight colors of 44px do not fit a phone on its side: the list scrolls
      await page.setViewportSize({ width: 844, height: 300 })
      const lastColor = page
        .getByRole('menu')
        .last()
        .getByRole('menuitem')
        .last()
      await lastColor.scrollIntoViewIfNeeded()
      await expect(lastColor).toBeInViewport({ ratio: 1 })
      await expect(
        page
          .getByTestId(`sortable-column-${STATUS_IDS.pending}`)
          .locator('[aria-label^="Drag to reorder"]'),
      ).toHaveCSS('opacity', '1')
    })
  })
})

/** Opens the Test Board and waits until its columns can be dragged. */
async function openTestBoard(page: Page): Promise<void> {
  await page.goto(`/board/${BOARD_IDS.testBoard}`)
  await expect(
    page
      .getByTestId(`sortable-column-${STATUS_IDS.pending}`)
      .locator('[aria-label^="Drag to reorder"]'),
  ).toBeVisible()
}
