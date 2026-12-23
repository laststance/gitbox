/**
 * Tells whether a key was typed into a field, where it is text and not a
 * shortcut. Asked by the shortcuts of the page that are a bare letter:
 * {@link useKanbanUndo} and {@link useNavigationShortcuts}.
 *
 * @param target - The target of the keyboard event.
 * @returns
 * - `true` for an input, a text area, a select and anything contenteditable
 * - `false` for everything else, the page itself included
 * @example
 * isTypingTarget(document.querySelector('input')) // => true
 * isTypingTarget(document.body)                   // => false
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  )
}
