/**
 * useVigilKeys Hook
 *
 * The keys of the page `/vigil`: J and K go from row to row, E opens and closes
 * the quiet list. Enter needs no listener, a focused button has it.
 */

import { useEffect, useEffectEvent, type RefObject } from 'react'

import { isOverlayOpen } from '@/lib/utils/is-overlay-open'
import { isTypingTarget } from '@/lib/utils/is-typing-target'

import { findFocusedRowIndex, focusRowControl } from './row-focus'

/**
 * Listens while the page is shown.
 *
 * A key is left alone while the user types in a field, while the details, a
 * menu or the command palette lies over the page, and together with ⌘, Ctrl,
 * Alt or Shift. {@link ShortcutsHelp} names the keys on this page. Called by
 * {@link VigilPage}.
 *
 * @param rowsRef - The element around every row of the page.
 * @param onToggleQuiet - Called by E.
 * @example
 * useVigilKeys(rowsRef, toggleQuiet)
 */
export function useVigilKeys(
  rowsRef: RefObject<HTMLElement | null>,
  onToggleQuiet: () => void,
): void {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (event.defaultPrevented || isTypingTarget(event.target)) return
    // Caps Lock makes a J of j
    const key = event.key.toLowerCase()
    if (key !== 'j' && key !== 'k' && key !== 'e') return
    // Asked last: it searches the document
    if (isOverlayOpen()) return
    event.preventDefault()

    if (key === 'e') {
      // A key that is held down would open and close the list again and again
      if (!event.repeat) onToggleQuiet()
      return
    }
    // -1 without a focused row: J goes to the first, and K nowhere
    const rowIndex = findFocusedRowIndex(rowsRef.current)
    const nextIndex = key === 'j' ? rowIndex + 1 : rowIndex - 1
    if (nextIndex >= 0) focusRowControl(rowsRef.current, nextIndex, 'details')
  })

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return (): void => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
