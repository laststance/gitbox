/**
 * Focus Board Drag
 *
 * Tells dnd-kit how a card moves between the columns of Focus Board. The id
 * of a droppable is the name of its column.
 */

import {
  KeyboardCode,
  pointerWithin,
  rectIntersection,
  type Announcements,
  type ClientRect,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCodes,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core'

/**
 * dnd-kit also drops on Tab. A key that is pressed to leave must not save, so
 * here it puts the card back, as Escape does.
 */
export const FOCUS_KEYBOARD_CODES: KeyboardCodes = {
  start: [KeyboardCode.Space, KeyboardCode.Enter],
  cancel: [KeyboardCode.Esc, KeyboardCode.Tab],
  end: [KeyboardCode.Space, KeyboardCode.Enter],
}

/** Room for the name of a column above the card that is moved into it. */
const COLUMN_NAME_HEIGHT_PX = 48

/** Whether a column lies on the side of another one that an arrow key points to. */
const IS_ON_SIDE: Partial<
  Record<string, (column: ClientRect, from: ClientRect) => boolean>
> = {
  [KeyboardCode.Right]: (column, from) => column.left >= from.right,
  [KeyboardCode.Left]: (column, from) => column.right <= from.left,
  [KeyboardCode.Down]: (column, from) => column.top >= from.bottom,
  [KeyboardCode.Up]: (column, from) => column.bottom <= from.top,
}

/**
 * Moves a card that was picked up with the keyboard into the nearest column
 * in the direction of an arrow key.
 *
 * dnd-kit moves it by 25px for each press by default: ten presses for one
 * column. The columns are found by where they stand, so the keys do what they
 * show with four columns, two rows and one column alike. Passed to
 * {@link OwnElementKeyboardSensor} by {@link FocusBoard}.
 *
 * @param event - The key.
 * @param args - Where the card and the columns are.
 * @returns Where the card goes, which is where it is when no column lies that
 *   way. Nothing for any other key.
 * @example
 * useSensor(OwnElementKeyboardSensor, { coordinateGetter: moveToNextColumn })
 */
export const moveToNextColumn: KeyboardCoordinateGetter = (
  event,
  { context, currentCoordinates },
) => {
  const isOnSide = IS_ON_SIDE[event.code]
  if (!isOnSide) return undefined
  // dnd-kit leaves the key to the browser when it scrolls to the column, and
  // the browser then scrolls the page by a line of its own
  event.preventDefault()

  const { droppableRects, over, collisionRect } = context
  const from = over ? droppableRects.get(over.id) : collisionRect
  if (!from) return currentCoordinates

  const distanceTo = (column: ClientRect): number =>
    Math.hypot(column.left - from.left, column.top - from.top)
  const [target] = [...droppableRects.values()]
    .filter((column) => isOnSide(column, from))
    .toSorted((left, right) => distanceTo(left) - distanceTo(right))
  if (!target) return currentCoordinates

  const isSideways =
    event.code === KeyboardCode.Right || event.code === KeyboardCode.Left
  return {
    x: target.left + (currentCoordinates.x - from.left),
    // Columns beside each other are equally high: the card stays in sight
    y: isSideways ? currentCoordinates.y : target.top + COLUMN_NAME_HEIGHT_PX,
  }
}

/**
 * Finds the column a card would be dropped on.
 *
 * The pointer decides, and for the keyboard, which has none, the corner of
 * the card that {@link moveToNextColumn} puts into a column: a high card
 * covers more of the column below a short one than of that one. Between two
 * columns it is the one the card covers most. Far from every column it is
 * none, and the card goes back. Passed to dnd-kit by {@link FocusBoard}.
 *
 * @param args - Where the pointer, the card and the columns are.
 * @returns The columns, the best one first.
 * @example
 * <DndContext collisionDetection={findColumnUnderCard}>
 */
export const findColumnUnderCard: CollisionDetection = (args) => {
  const { pointerCoordinates, collisionRect } = args
  const underPoint = pointerWithin({
    ...args,
    pointerCoordinates: pointerCoordinates ?? {
      x: collisionRect.left,
      y: collisionRect.top,
    },
  })
  return underPoint.length > 0 ? underPoint : rectIntersection(args)
}

/** What a card tells dnd-kit about itself, for {@link FOCUS_ANNOUNCEMENTS}. */
export interface FocusCardDragData {
  fullName: string
  columnName: string
}

/** Heard on the handle of a card, after its name. */
export const FOCUS_DRAG_INSTRUCTIONS =
  'Press Space to pick it up. The arrow keys move it to another column, Space drops it there, and Escape puts it back.'

/** What a screen reader says while a card is moved. */
export const FOCUS_ANNOUNCEMENTS: Announcements = {
  onDragStart: ({ active }) => {
    const { fullName, columnName } = readDragData(active)
    return `Picked up ${fullName} in ${columnName}.`
  },
  onDragOver: ({ active, over }) =>
    `${readDragData(active).fullName} is over ${over?.id ?? 'no column'}.`,
  onDragEnd: ({ active, over }) => {
    const { fullName, columnName } = readDragData(active)
    return over && over.id !== columnName
      ? `${fullName} moved to ${over.id}.`
      : `${fullName} stays in ${columnName}.`
  },
  onDragCancel: ({ active }) => {
    const { fullName, columnName } = readDragData(active)
    return `${fullName} is back in ${columnName}.`
  },
}

function readDragData(active: DragEndEvent['active']): FocusCardDragData {
  // The cards are the only draggables of the page, and each of them sets this
  return active.data.current as FocusCardDragData
}
