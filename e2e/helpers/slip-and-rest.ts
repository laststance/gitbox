/**
 * A mouse that slips and a finger that rests, as a hand does it.
 *
 * Both start a drag on the board when they begin on a card itself. Playwright's
 * own click does not move and its tap lifts the finger at once, so neither
 * shows what a control inside a card does then.
 */

import type { Locator, Page } from '@playwright/test'

/** More than the 8px of mouse travel that start a drag on the board. */
const SLIP_PX = 12

/** More than the 200ms a finger rests before the board picks a card up. */
const REST_MS = 300

/** The box of an element on the page, as Playwright measures it. */
type Box = NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>

/**
 * Waits until an element stands still and tells where it is. A card slides
 * 20px into its place when the board appears, and a place that is measured
 * during those 200ms is one the card has left when the press arrives.
 * @param target - The element to measure.
 * @returns The box of the element on the page.
 * @example
 * const { x, y } = await boxAtRest(page.getByTestId('repo-name'))
 */
export async function boxAtRest(target: Locator): Promise<Box> {
  // A trial hover runs Playwright's checks, one of which is that the element no longer moves
  await target.hover({ trial: true })
  const box = await target.boundingBox()
  if (!box) throw new Error('boxAtRest: the target is not on the page')
  return box
}

/**
 * Presses the mouse on an element, lets it slip sideways while it is down and
 * releases it there, as a hand does that moves during a click.
 * @param page - The page of the test.
 * @param target - The element to click. It has to be wider than 16px plus the slip.
 * @param whileDown - Runs after the slip and before the mouse is released.
 * @example
 * await clickWithSlip(page, openNote)
 * await expect(page.getByTestId('note-modal')).toBeVisible()
 */
export async function clickWithSlip(
  page: Page,
  target: Locator,
  whileDown?: () => Promise<void>,
): Promise<void> {
  const box = await boxAtRest(target)
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 16, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 16 + SLIP_PX, y, { steps: 6 })
  await whileDown?.()
  await page.mouse.up()
}

/**
 * Puts a finger on the middle of an element, lets it rest there and lifts it.
 * @param page - The page of the test. Its context needs `hasTouch`.
 * @param target - The element to touch.
 * @param whileResting - Runs after the rest and before the finger lifts.
 * @example
 * await restFingerOn(page, card, async () => {
 *   await expect(card).toHaveCSS('opacity', '0.5')
 * })
 */
export async function restFingerOn(
  page: Page,
  target: Locator,
  whileResting?: () => Promise<void>,
): Promise<void> {
  const box = await boxAtRest(target)
  const point = {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
  }
  const devTools = await page.context().newCDPSession(page)
  await devTools.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [point],
  })
  await page.waitForTimeout(REST_MS)
  await whileResting?.()
  await devTools.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await devTools.detach()
}
