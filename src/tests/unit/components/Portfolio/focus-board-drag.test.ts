/**
 * Unit Tests: how a card moves between the columns of Focus Board
 *
 * The columns are rectangles here, as they stand on a wide page, on a page
 * with two rows and on a phone. A browser test drags a real card.
 *
 * @see src/components/Portfolio/focus-board-drag.ts
 */

import type {
  ClientRect,
  CollisionDetection,
  KeyboardCoordinateGetter,
  UniqueIdentifier,
} from '@dnd-kit/core'
import { describe, expect, test } from 'vitest'

import {
  findColumnUnderCard,
  moveToNextColumn,
} from '@/components/Portfolio/focus-board-drag'

type Columns = Record<string, ClientRect>

const box = (
  left: number,
  top: number,
  width: number,
  height: number,
): ClientRect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
})

const FOUR_COLUMNS: Columns = {
  Now: box(0, 100, 280, 600),
  Waiting: box(292, 100, 280, 600),
  Later: box(584, 100, 280, 600),
  Shipped: box(876, 100, 280, 600),
}
const TWO_ROWS: Columns = {
  Now: box(0, 100, 400, 300),
  Waiting: box(412, 100, 400, 300),
  Later: box(0, 412, 400, 900),
  Shipped: box(412, 412, 400, 900),
}
/** Waiting is empty: 160px high, and lower than a card. */
const ONE_COLUMN: Columns = {
  Now: box(0, 100, 340, 700),
  Waiting: box(0, 812, 340, 160),
  Later: box(0, 984, 340, 900),
  Shipped: box(0, 1896, 340, 160),
}

/** Presses an arrow key while a card is over a column. */
function press(
  code: string,
  columns: Columns,
  over: string,
  card: ClientRect,
): { x: number; y: number } | undefined {
  const event = new KeyboardEvent('keydown', { code, cancelable: true })
  const context = {
    droppableRects: new Map<UniqueIdentifier, ClientRect>(
      Object.entries(columns),
    ),
    over: { id: over },
    collisionRect: card,
  }
  const position = moveToNextColumn(event, {
    active: 1,
    currentCoordinates: { x: card.left, y: card.top },
    context,
  } as unknown as Parameters<KeyboardCoordinateGetter>[1])
  // The browser must not scroll the page by a line as well
  expect(event.defaultPrevented).toBe(code.startsWith('Arrow'))
  return position ?? undefined
}

/** The column a card would be dropped on. */
function findColumn(
  columns: Columns,
  card: ClientRect,
  pointerCoordinates: { x: number; y: number } | null,
): UniqueIdentifier | undefined {
  const args = {
    active: { id: 1 },
    collisionRect: card,
    droppableRects: new Map(Object.entries(columns)),
    droppableContainers: Object.keys(columns).map((id) => ({ id })),
    pointerCoordinates,
  } as unknown as Parameters<CollisionDetection>[0]
  return findColumnUnderCard(args)[0]?.id
}

describe('the arrow keys', () => {
  test('move a card to the column beside it, at the same height', () => {
    // Arrange
    const cardInLater = box(596, 340, 256, 180)

    // Act
    const position = press('ArrowLeft', FOUR_COLUMNS, 'Later', cardInLater)

    // Assert
    expect(position).toEqual({ x: 304, y: 340 })
  })

  test('lead down to the column below in two rows', () => {
    expect(
      press('ArrowDown', TWO_ROWS, 'Waiting', box(424, 160, 376, 180)),
    ).toEqual({ x: 424, y: 460 })
    expect(
      press('ArrowRight', TWO_ROWS, 'Now', box(12, 160, 376, 180)),
    ).toEqual({ x: 424, y: 160 })
  })

  test('leave a card where it is when no column lies that way', () => {
    // Arrange
    const cardInNow = box(12, 160, 256, 180)

    // Act + Assert
    expect(press('ArrowLeft', FOUR_COLUMNS, 'Now', cardInNow)).toEqual({
      x: 12,
      y: 160,
    })
    expect(press('ArrowDown', FOUR_COLUMNS, 'Now', cardInNow)).toEqual({
      x: 12,
      y: 160,
    })
  })

  test('stop at each column of a phone, also at one lower than the card', () => {
    // Arrange
    const cardHeight = 320

    // Act
    const inWaiting = press(
      'ArrowDown',
      ONE_COLUMN,
      'Now',
      box(12, 160, 316, cardHeight),
    )!
    const cardInWaiting = box(inWaiting.x, inWaiting.y, 316, cardHeight)

    // Assert: it reaches into Later and is still over Waiting
    expect(inWaiting).toEqual({ x: 12, y: 860 })
    expect(findColumn(ONE_COLUMN, cardInWaiting, null)).toBe('Waiting')
    expect(press('ArrowDown', ONE_COLUMN, 'Waiting', cardInWaiting)).toEqual({
      x: 12,
      y: 1032,
    })
  })

  test('other keys move nothing', () => {
    expect(
      press('KeyA', FOUR_COLUMNS, 'Now', box(12, 160, 256, 180)),
    ).toBeUndefined()
  })
})

describe('the column a card is dropped on', () => {
  const card = box(500, 200, 256, 180)

  test('is the one under the pointer, whatever the card covers', () => {
    expect(findColumn(FOUR_COLUMNS, card, { x: 560, y: 210 })).toBe('Waiting')
  })

  test('is the one the card covers most when the pointer is between two', () => {
    expect(findColumn(FOUR_COLUMNS, card, { x: 578, y: 210 })).toBe('Later')
  })

  test('is none far away from all of them', () => {
    expect(
      findColumn(FOUR_COLUMNS, box(500, 900, 256, 180), { x: 600, y: 950 }),
    ).toBeUndefined()
  })
})
