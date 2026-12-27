/**
 * Board Settings Dialog on a Phone E2E Tests
 *
 * Below 512px the dialog is as wide as the screen. On a phone its three tabs
 * in one row are wider than that, and a row that is wider than the dialog
 * made the whole dialog scroll sideways. The tabs take a second row there:
 * at 375px General and Cards stay in the first one and Danger Zone stands
 * alone in the second (measured on 2026-10-16).
 *
 * Only a browser lays the dialog out, so these tests measure it. What the
 * tabs and their panels are named is in the unit tests, and a board name
 * that cannot break is in names-that-cannot-break.spec.ts.
 *
 * @see src/tests/unit/components/Boards/BoardSettingsDialog.test.tsx
 */

import { expect, test } from '../fixtures/coverage'
import { BOARD_IDS } from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

/** A small phone held upright: the dialog is as wide as this screen. */
const PHONE_VIEWPORT = { width: 375, height: 667 }

test.describe('Board Settings dialog on a 375px phone', () => {
  test.use({ storageState: 'e2e/.auth/user.json', viewport: PHONE_VIEWPORT })

  for (const tabName of ['General', 'Cards', 'Danger Zone']) {
    // Value: protects=every tab of the board settings can be read and reached on a phone without moving the dialog sideways; fails_when=something in the dialog is wider than the dialog again, as the row of the tabs once was, so it scrolls sideways and a tab lies outside it, or the dialog itself is wider than the screen; why_new=no test opened this dialog on a narrow screen, and happy-dom lays nothing out; seam=none; no_claim=other dialogs, and widths between 375px and 640px
    test(`shows the ${tabName} tab without a sideways scroll, with all three tabs inside the dialog`, async ({
      page,
    }) => {
      // Arrange: the columns are drawn once the page answers to clicks
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      await expect(
        page.getByRole('heading', { name: 'Pending', exact: true }),
      ).toBeVisible({ timeout: 15000 })
      await openBoardSettings(page)
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()

      // Act
      await dialog.getByRole('tab', { name: tabName, exact: true }).click()

      // Assert
      await expect(
        dialog.getByRole('tabpanel', { name: tabName, exact: true }),
      ).toBeVisible()
      const layout = await dialog.evaluate((element) => {
        const dialogBox = element.getBoundingClientRect()
        const screenWidthPx = document.documentElement.clientWidth
        return {
          // The dialog against the screen: a dialog that is wider than the
          // screen can hold all of its own content and still cut it off
          beyondScreenPx: Math.max(
            0,
            Math.round(-dialogBox.left),
            Math.round(dialogBox.right - screenWidthPx),
          ),
          hiddenWidthPx: element.scrollWidth - element.clientWidth,
          tabsOutsideTheDialog: [...element.querySelectorAll('[role="tab"]')]
            .filter((tab) => {
              const tabBox = tab.getBoundingClientRect()
              return (
                tabBox.left < dialogBox.left || tabBox.right > dialogBox.right
              )
            })
            .map((tab) => tab.textContent),
        }
      })
      expect(layout).toEqual({
        beyondScreenPx: 0,
        hiddenWidthPx: 0,
        tabsOutsideTheDialog: [],
      })
    })
  }

  // Value: protects=the arrow keys follow the order of the page when the tabs take two rows; fails_when=an arrow key goes by rows, or stops at the end of the first one; why_new=board-settings.spec.ts has all tabs in one row; seam=none; no_claim=none
  test('Right goes from the last tab of the first row to the tab in the second', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await openBoardSettings(page)
    const dialog = page.getByRole('dialog')
    const cards = dialog.getByRole('tab', { name: 'Cards' })
    const danger = dialog.getByRole('tab', { name: 'Danger Zone' })
    await cards.click()
    const cardsBox = await cards.boundingBox()
    const dangerBox = await danger.boundingBox()
    expect(dangerBox?.y).toBeGreaterThan(cardsBox?.y ?? Infinity)

    // Act
    await page.keyboard.press('ArrowRight')

    // Assert
    await expect(danger).toBeFocused()
    await expect(
      dialog.getByRole('button', { name: 'Delete Board' }),
    ).toBeVisible()
  })

  test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: true })

    // Value: protects=each tab is large enough for a finger, and a finger on one row never hits the other; fails_when=the tabs are 40px high again, or a larger hit box lies over the row below; why_new=no test measured the tabs; seam=none; no_claim=the other controls of the dialog
    test('every tab is 44px high and none lies over another', async ({
      page,
    }) => {
      // Arrange
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      await openBoardSettings(page)
      const tabs = page.getByRole('dialog').getByRole('tab')
      await expect(tabs).toHaveCount(3)
      expect(
        await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
      ).toBe(true)

      // The dialog grows from 95% while it opens
      await page
        .getByRole('dialog')
        .evaluate(async (dialog) =>
          Promise.all(
            dialog.getAnimations().map(async (animation) => animation.finished),
          ),
        )

      // Act
      const boxes = await tabs.evaluateAll((elements) =>
        elements.map((element) => {
          const { top, bottom, left, right } = element.getBoundingClientRect()
          return { top, bottom, left, right }
        }),
      )

      // Assert
      for (const box of boxes) {
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(44)
        expect(box.right - box.left).toBeGreaterThanOrEqual(44)
      }
      const overlaps = boxes.flatMap((first, index) =>
        boxes
          .slice(index + 1)
          .filter(
            (second) =>
              first.left < second.right &&
              second.left < first.right &&
              first.top < second.bottom &&
              second.top < first.bottom,
          ),
      )
      expect(overlaps).toEqual([])

      // A tap on the tab of the second row opens its panel
      await page
        .getByRole('dialog')
        .getByRole('tab', { name: 'Danger Zone' })
        .tap()
      await expect(
        page.getByRole('dialog').getByRole('button', { name: 'Delete Board' }),
      ).toBeVisible()
    })
  })
})
