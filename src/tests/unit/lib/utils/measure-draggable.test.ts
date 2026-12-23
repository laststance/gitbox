/**
 * Unit Tests: measureDraggable()
 *
 * Where the copy of a dragged column or card starts. happy-dom lays nothing
 * out, so the rectangles are given.
 *
 * @see src/lib/utils/measure-draggable.ts
 */

import { afterEach, describe, expect, test } from 'vitest'

import { measureDraggable } from '@/lib/utils/measure-draggable'

/** Gives an element a place on the screen. */
function placeAt(element: Element, top: number, height: number): void {
  element.getBoundingClientRect = () => new DOMRect(88, top, 280, height)
}

/** A board that begins at 89px, with one column and one card on it. */
function renderBoard(): { column: HTMLElement; card: HTMLElement } {
  document.body.innerHTML =
    '<div data-board-scroller><div data-column-lane></div><div data-card></div></div>'
  placeAt(document.querySelector('[data-board-scroller]')!, 89, 786)
  return {
    column: document.querySelector<HTMLElement>('[data-column-lane]')!,
    card: document.querySelector<HTMLElement>('[data-card]')!,
  }
}

describe('measureDraggable()', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  test('counts a column that begins above the board from the top of the board', () => {
    // Arrange: scrolled by 1400px
    const { column } = renderBoard()
    placeAt(column, -1287, 3000)

    // Act
    const rect = measureDraggable(column)

    // Assert: the end of the column stays where it is
    expect(rect.top).toBe(89)
    expect(rect.top + rect.height).toBe(1713)
  })

  test('takes a column that is in sight as it is', () => {
    const { column } = renderBoard()
    placeAt(column, 113, 600)

    expect(measureDraggable(column)).toMatchObject({ top: 113, height: 600 })
  })

  test('takes a card as it is, also when it begins above the board', () => {
    const { card } = renderBoard()
    placeAt(card, 40, 160)

    expect(measureDraggable(card)).toMatchObject({ top: 40, height: 160 })
  })
})
