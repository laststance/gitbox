import { getClientRect, type ClientRect } from '@dnd-kit/core'

/**
 * Tells dnd-kit where a dragged card or column stands on the screen. The copy
 * that follows the pointer starts there.
 *
 * Exists for a column on a board that is scrolled: its name stays at the top
 * and can be dragged from there, while the column itself begins far above the
 * screen. Measured whole, its copy started up there too and hung at the top
 * edge, away from the pointer. So a column counts from where it is in sight.
 * Passed to the `DndContext` of {@link KanbanBoard} as `measuring`.
 *
 * @param element - What is dragged. A column carries `data-column-lane`.
 * @returns
 * - For a column: its rectangle without the part above the scrolling board
 * - For a card: its rectangle
 * @example
 * // The column begins 1400px above the board, which begins at 89px
 * measureDraggable(column) // => { top: 89, … }
 */
export function measureDraggable(element: HTMLElement): ClientRect {
  const rect = getClientRect(element, { ignoreTransform: true })
  if (!element.hasAttribute('data-column-lane')) return rect

  const boardTop = element
    .closest('[data-board-scroller]')
    ?.getBoundingClientRect().top
  if (boardTop === undefined || rect.top >= boardTop) return rect
  return { ...rect, top: boardTop, height: rect.bottom - boardTop }
}
