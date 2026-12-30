import type { SyntheticEvent } from 'react'

import { startedOnOwnElement } from '@/lib/utils/started-on-own-element'

/**
 * What takes a press or a key of its own inside a draggable element: a
 * button, a link, a field, and an element that says so with `data-no-drag`.
 * The box of the comment editor says so: its counter and the space around its
 * field are neither a field nor a button.
 */
const NO_DRAG_SELECTOR =
  'button, a[href], input, select, textarea, [contenteditable]:not([contenteditable="false"]), [data-no-drag]'

/**
 * Marks a link that is a place to drag by all the same: the title of a card,
 * and a page link of the sidebar. {@link ignoreClickAfterLift} keeps it from
 * opening after a drag.
 */
export const DRAG_LINK_SELECTOR = '[data-drag-link]'

/**
 * Tells whether a press or a key may pick up the element that listens for it.
 *
 * A card and a column header are dragged by a press or a key on themselves.
 * Both hold things that take presses and keys of their own: menus and dialogs,
 * which are drawn in a portal while React hands their events up to the element
 * that rendered them ({@link startedOnOwnElement}), and buttons inside the
 * element. Taken for the card's own, a mouse that slipped more than 8px on a
 * menu item or on a button, a finger that rested 200ms on it and Enter on the
 * button picked the card up, and the item or the button never answered. Called by the
 * activators of {@link OwnElementMouseSensor}, {@link OwnElementTouchSensor}
 * and {@link OwnElementKeyboardSensor}.
 *
 * A comment is not a control here although it opens its editor on a click: it
 * is a `div` with the role of a button and most of a card's surface, and a
 * card is picked up there as anywhere else. Its keys stay its own because it
 * prevents their default, which dnd-kit takes for "handled".
 *
 * The title of a card is a link and a place the card is dragged by, and a page
 * link of the sidebar is dragged itself ({@link DRAG_LINK_SELECTOR}). A plain
 * press on either may start a drag; a key and a press that is a command to the
 * link do not.
 *
 * @param event - The press or the key as React hands it to the element that has the drag listeners.
 * @returns
 * - `true`: it started on the listening element, on a plain part of it, on a handle that is a button itself, or as a plain press on the title
 * - `false`: it started in a menu or a dialog drawn elsewhere, or on a button, a link, a field or a `data-no-drag` element inside the element
 * @example
 * mayStartDrag(pressOnTheTitleOfTheCard) // => true
 * mayStartDrag(pressOnTheOpenNoteButtonOfTheCard) // => false
 * mayStartDrag(pressOnAMenuItemOfTheCard) // => false
 * mayStartDrag(pressOnTheCounterOfTheCommentEditor) // => false
 * mayStartDrag(pressOnTheTitleWithCtrlHeldDown) // => false
 */
export function mayStartDrag(event: SyntheticEvent): boolean {
  if (!startedOnOwnElement(event)) return false
  const { target, currentTarget } = event
  const noDragElement =
    target instanceof Element ? target.closest(NO_DRAG_SELECTOR) : null
  if (noDragElement?.matches(DRAG_LINK_SELECTOR)) {
    return isPlainPress(event.nativeEvent)
  }
  // A button that has the drag listeners is the handle itself, and a control
  // around the listening element is not one of its own
  return (
    noDragElement === null ||
    noDragElement === currentTarget ||
    !currentTarget.contains(noDragElement)
  )
}

/**
 * Whether an event is a finger, or the main mouse button without a key.
 *
 * Another button and a held key are commands to a link: a new tab, a new
 * window, a download, and with Ctrl on a Mac its context menu, which dnd-kit
 * prevents from the press on. Called by {@link mayStartDrag} for a link that
 * is dragged by.
 */
function isPlainPress(event: Event): boolean {
  if (event.type === 'touchstart') return true
  return (
    event.type === 'mousedown' &&
    event instanceof MouseEvent &&
    event.button === 0 &&
    !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
  )
}
