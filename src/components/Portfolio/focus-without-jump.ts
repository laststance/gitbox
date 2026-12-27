/**
 * Puts the focus on an element, and scrolls to it for a keyboard user only.
 *
 * Whoever uses a mouse or a finger looks at the place they pressed: when the
 * control that had the focus is gone, the page must not jump to where its
 * card went. The browser knows which of the two it was, it draws the focus
 * ring by it.
 *
 * Called by {@link useFocusFollowsCard} and {@link CompareBar}.
 *
 * @param element - What gets the focus.
 * @example
 * focusWithoutJump(checkbox)
 */
export function focusWithoutJump(element: HTMLElement): void {
  element.focus({ preventScroll: true })
  if (element.matches(':focus-visible')) {
    element.scrollIntoView({ block: 'nearest' })
  }
}
