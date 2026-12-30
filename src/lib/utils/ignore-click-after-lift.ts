import { LIFTS_CARD_SELECTOR } from '@/lib/utils/may-start-drag'

/** Ends the listeners of the lift before, when no press came in between. */
let listening: AbortController | null = null

/**
 * Keeps the press that lifted a card from opening the link it started on.
 *
 * The title of a card is a link and a place the card is dragged by. A press
 * that ends over the element it began on sends a click, however long it was.
 * While a card is dragged its copy lies over the title and takes that click.
 * Once the drag was cancelled (Escape, a resized window) the copy is gone, and
 * the button or the finger goes up over the link. dnd-kit stops a click from
 * reaching the page and not from being followed, and no longer than 50 ms
 * after it has let go. So its default is prevented here, on `window` in the
 * capture phase, before dnd-kit sees it.
 *
 * Called by {@link KanbanBoard} when a drag starts. The next press ends it,
 * not the end of the drag: after a cancel the button is still down.
 *
 * @example
 * <DndContext onDragStart={ignoreClickAfterLift}>...</DndContext>
 */
export function ignoreClickAfterLift(): void {
  listening?.abort()
  listening = new AbortController()
  const { signal } = listening

  window.addEventListener(
    'click',
    (event) => {
      // Enter on a link sends a click too, and its detail is 0
      const isFromKey = event.detail === 0
      if (isFromKey || !(event.target instanceof Element)) return
      if (event.target.closest(LIFTS_CARD_SELECTOR)) event.preventDefault()
    },
    { capture: true, signal },
  )
  window.addEventListener('pointerdown', () => listening?.abort(), {
    capture: true,
    signal,
  })
}
