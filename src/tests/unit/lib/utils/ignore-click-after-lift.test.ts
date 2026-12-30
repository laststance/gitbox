/**
 * Unit Tests: a press that lifted a card does not open the title it was on
 *
 * The clicks are made up here. That a browser sends one to the title after
 * Escape has ended the drag is checked in a browser.
 *
 * @see src/lib/utils/ignore-click-after-lift.ts
 * @see e2e/logged-in/card-title-link.spec.ts
 */

import { afterEach, beforeEach, expect, test } from 'vitest'

import { ignoreClickAfterLift } from '@/lib/utils/ignore-click-after-lift'

/** Clicks an element as a pointer does; `false` when nothing may follow it. */
function click(testId: string, detail = 1): boolean {
  const element = document.querySelector(`[data-testid="${testId}"]`)!
  return element.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail }),
  )
}

const pressDown = (): boolean =>
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))

beforeEach(() => {
  document.body.innerHTML = `
    <a href="#website" data-drag-link><span data-testid="title">pandabrew</span></a>
    <a href="#proof" data-testid="other-link">Proof</a>`
})

afterEach(() => {
  pressDown()
  document.body.innerHTML = ''
})

test('keeps the title closed for the click of the press that lifted the card', () => {
  // Arrange
  ignoreClickAfterLift()

  // Act and assert
  expect(click('title')).toBe(false)
})

// Value: protects=nobody hears the click of a drag: not the bar at the top of the page, which would run for a page that never comes, and not the sidebar, which would close; fails_when=only its default is prevented; why_new=a page link of the sidebar is under the pointer when it is dropped; seam=the click is made up; no_claim=that nothing else starts the bar, see sidebar-page-order.spec.ts
test('lets nobody hear that click', () => {
  // Arrange
  const heard: string[] = []
  const link = document.querySelector('a')!
  const listenAt = (target: EventTarget, name: string): void =>
    target.addEventListener('click', () => heard.push(name), { once: true })
  listenAt(link, 'link')
  listenAt(document, 'document')
  ignoreClickAfterLift()

  // Act
  click('title')

  // Assert
  expect(heard).toEqual([])

  // Act and assert: the next one is heard
  pressDown()
  click('title')
  expect(heard).toEqual(['link', 'document'])
})

test('opens the title again with the next press', () => {
  // Arrange
  ignoreClickAfterLift()
  click('title')

  // Act
  pressDown()

  // Assert
  expect(click('title')).toBe(true)
})

test('opens the title for Enter after a drag, whose click has no press', () => {
  // Arrange
  ignoreClickAfterLift()

  // Act and assert: a key on a link sends a click with detail 0
  expect(click('title', 0)).toBe(true)
})

test('leaves every other link of the page alone', () => {
  // Arrange
  ignoreClickAfterLift()

  // Act and assert
  expect(click('other-link')).toBe(true)
})

test('ends with one press after two lifts by keyboard, which have none in between', () => {
  // Arrange
  ignoreClickAfterLift()
  ignoreClickAfterLift()

  // Act
  pressDown()

  // Assert
  expect(click('title')).toBe(true)
})
