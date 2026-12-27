/**
 * Unit Tests: forgivingCollisionDetection() and cardGridCollisionDetection()
 *
 * What a dragged column or card is held to be over.
 *
 * @see src/hooks/board/useKanbanDnD.ts
 */

import type { CollisionDetection } from '@dnd-kit/core'
import { describe, expect, test } from 'vitest'

import {
  cardGridCollisionDetection,
  forgivingCollisionDetection,
} from '@/hooks/board/useKanbanDnD'

type Arguments = Parameters<CollisionDetection>[0]

const COLUMN_RECT = { top: 0, left: 0, width: 280, height: 900 }
const CARD_RECT = { top: 40, left: 16, width: 248, height: 160 }

/** Something on the board that can be dropped on. */
function makeTarget(
  id: string,
  rect: typeof COLUMN_RECT,
  data: Record<string, unknown>,
) {
  return {
    id,
    rect: {
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
    },
    container: { id, data: { current: data } },
  }
}

/** The pointer is over the name of a column, with a card scrolled under it. */
function dragOverStuckName(activeData: Record<string, unknown>) {
  const targets = [
    makeTarget('done', COLUMN_RECT, { type: 'column', status: { id: 'done' } }),
    makeTarget('droppable-done', COLUMN_RECT, {
      type: 'column',
      statusId: 'done',
    }),
    makeTarget('card-1', CARD_RECT, { sortable: {} }),
  ]
  const collisions = forgivingCollisionDetection({
    active: { id: 'dragged', data: { current: activeData } },
    collisionRect: targets[2]!.rect,
    droppableRects: new Map(targets.map(({ id, rect }) => [id, rect])),
    droppableContainers: targets.map(({ container }) => container),
    pointerCoordinates: { x: 100, y: 60 },
  } as unknown as Arguments)
  return collisions.map(({ id }) => id)
}

describe('forgivingCollisionDetection()', () => {
  // Value: protects=a column dropped on the name of another one changes places with it on a scrolled board too; fails_when=the card that lies under the name is found first, and the drop does nothing; why_new=the names did not stay at the top before; seam=dnd-kit's containers are given; no_claim=the drag itself (kanban-dnd specs)
  test('a dragged column finds the column, not the card under its name', () => {
    expect(dragOverStuckName({ type: 'column' })).toEqual(['done'])
  })

  test('a dragged card still finds the card it is over', () => {
    expect(dragOverStuckName({ sortable: {} })).toContain('card-1')
  })
})

/** A tall card, a gap of 16px and a short card, as on a board without columns. */
function dragOverGrid(pointer: { x: number; y: number } | null) {
  const targets = [
    makeTarget('left', { top: 0, left: 0, width: 280, height: 400 }, {}),
    makeTarget('right', { top: 0, left: 296, width: 280, height: 120 }, {}),
  ]
  const collisions = cardGridCollisionDetection({
    active: { id: 'left', data: { current: {} } },
    // The tall card has just been picked up. Its copy holds the title only
    collisionRect: { ...targets[0]!.rect, height: 70, bottom: 70 },
    droppableRects: new Map(targets.map(({ id, rect }) => [id, rect])),
    droppableContainers: targets.map(({ container }) => container),
    pointerCoordinates: pointer,
  } as unknown as Arguments)
  return collisions.map(({ id }) => id)
}

describe('cardGridCollisionDetection()', () => {
  test.each([
    { place: 'on a card', pointer: { x: 100, y: 50 }, first: 'left' },
    {
      place: 'in the gap, nearer to the left card',
      pointer: { x: 284, y: 50 },
      first: 'left',
    },
    {
      place: 'in the gap, nearer to the right card',
      pointer: { x: 292, y: 50 },
      first: 'right',
    },
    {
      place: 'under the short card',
      pointer: { x: 500, y: 200 },
      first: 'right',
    },
  ])('a card dropped $place goes to the $first one', ({ pointer, first }) => {
    expect(dragOverGrid(pointer)[0]).toBe(first)
  })

  test('a tall card picked up with the keyboard is over its own place until it is moved', () => {
    expect(dragOverGrid(null)[0]).toBe('left')
  })
})
