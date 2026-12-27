/**
 * Puts the focus on an element, and scrolls to it for a keyboard user only.
 *
 * Whoever uses a mouse or a finger looks at the place they pressed: when the
 * control that had the focus is gone, the page must not jump to where its
 * card went. The caller says which of the two it was: `:focus-visible` on
 * this element does not, a text field always matches it.
 *
 * Called by {@link useFocusFollowsCard} and {@link CompareBar}.
 *
 * @param element - What gets the focus.
 * @param isKeyboardUser - Whether the keyboard was used last.
 * @example
 * focusWithoutJump(checkbox, clearButton.matches(':focus-visible'))
 */
export function focusWithoutJump(
  element: HTMLElement,
  isKeyboardUser: boolean,
): void {
  element.focus({ preventScroll: true })
  if (isKeyboardUser) element.scrollIntoView({ block: 'nearest' })
}
