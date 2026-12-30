/**
 * Ends a drag of dnd-kit as Escape does, when the element that is moved by
 * keyboard loses the focus: such a drag listens on the whole page, and a space
 * that is typed into a field would drop it.
 *
 * dnd-kit has no function for it and reads the `code` alone; without a `key`
 * no layer takes it for an Escape of its own. Called on `blur` by
 * {@link DraggableFocusCard} and {@link SidebarPages}.
 *
 * @example
 * <button onBlur={isDragging ? cancelKeyboardDrag : undefined} />
 */
export function cancelKeyboardDrag(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
}
