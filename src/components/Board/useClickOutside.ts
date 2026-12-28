/**
 * useClickOutside Hook
 *
 * Tells an element that is open on the board when the user clicks elsewhere.
 */

import { useEffect, useEffectEvent, type RefObject } from 'react'

import { isFromToast } from '@/components/ui/toast-in-dialog'

/**
 * Calls back after a click that began and ended outside an element.
 *
 * It waits for the click and does not answer the press. An editor that closes
 * on the press gets lower while the button is still down: the card moves up
 * under the pointer, and the click misses what the user aimed at. A drag and a
 * finger that scrolls end without a click, so neither calls back (dnd-kit
 * stops the click after a drag before it gets here).
 *
 * The press is looked at too. A selection that starts in the field and ends
 * beside it gives a click on the parent of both, and the click that opened the
 * element ends while the listeners are already there. A press on a toast is
 * for the toast ({@link isFromToast}).
 *
 * A handler of React that stops a click does not keep it from here: in the app
 * React listens on the document as well.
 *
 * Called by {@link CommentInlineEdit}. React takes the listeners off while an
 * `<Activity>` hides the caller.
 *
 * @param elementRef - The element whose outside counts.
 * @param onClickOutside - What to do then. It runs after the `onClick` of what
 *   was clicked, and may change with each render.
 * @example
 * const boxRef = useRef<HTMLDivElement>(null)
 * useClickOutside(boxRef, () => setIsOpen(false))
 * return <div ref={boxRef}>…</div>
 */
export function useClickOutside(
  elementRef: RefObject<HTMLElement | null>,
  onClickOutside: () => void,
): void {
  const handleClickOutside = useEffectEvent(onClickOutside)

  useEffect(() => {
    let didPressOutside = false

    const isOutside = ({ target }: Event): boolean =>
      target instanceof Node && !elementRef.current?.contains(target)

    const notePress = (event: PointerEvent): void => {
      didPressOutside = isOutside(event) && !isFromToast(event)
    }

    const answerClick = (event: MouseEvent): void => {
      // A key on a button sends a click too, with a detail of 0. The press it
      // would be paired with is an old one, whose own click never came: that
      // of a drag, or of the right button
      const isFromPointer = event.detail > 0
      if (isFromPointer && didPressOutside && isOutside(event)) {
        handleClickOutside()
      }
    }

    // The press is caught on its way down: a menu may stop it on its way up
    document.addEventListener('pointerdown', notePress, true)
    document.addEventListener('click', answerClick)
    return (): void => {
      document.removeEventListener('pointerdown', notePress, true)
      document.removeEventListener('click', answerClick)
    }
  }, [elementRef])
}
