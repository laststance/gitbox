/**
 * Is Overlay Open
 *
 * Tells a shortcut of the page whether a layer lies on top of the page.
 */

/**
 * What tells that a layer lies on top of the page.
 *
 * By role: a dialog (Radix Dialog and Popover), a confirmation (AlertDialog),
 * a menu (DropdownMenu) and a list of options (Select). Radix renders each
 * of them only while it is open.
 *
 * By `main[inert]`: the page that was set aside. {@link Sidebar} does that
 * to `main` while it lies over the page below 768px, and it has no role of
 * a layer: it stays the sidebar. A card that Framer Motion marks `inert`
 * while it animates out of a column is not the page, so it is not asked.
 *
 * By `data-overlay`: a layer the app builds by hand and renders only while
 * it is open. {@link CommandPalette} has no role at all, and the panel of
 * {@link AddRepositoryCombobox} holds a list of options only while it has
 * repositories to offer, not while it loads them or finds none.
 */
const OVERLAY_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], main[inert], [data-overlay]'

/**
 * Tells whether a dialog, a menu, a list of options, the command palette,
 * the Add Repositories panel or the sidebar that lies over the page is open
 * right now. Exists so a shortcut that acts on the page
 * stays quiet while the user works in a layer on top of it: a key typed there
 * belongs to the layer, and the page behind it must not change. Called by
 * {@link useKanbanUndo} before Z undoes a drag.
 *
 * The whole document is asked, not the element the key was typed on: the
 * focus can rest on the page itself while a dialog is open, and a key typed
 * in the opened sidebar reaches the window like any other.
 *
 * @returns
 * - `true` while at least one such layer is in the document
 * - `false` when the page is all there is
 * @example
 * // The Move to Another Board dialog is open
 * isOverlayOpen() // => true
 * // 375px wide, the sidebar is open over the page (<main inert>)
 * isOverlayOpen() // => true
 * // The command palette is open (<div data-overlay>)
 * isOverlayOpen() // => true
 */
export function isOverlayOpen(): boolean {
  return document.querySelector(OVERLAY_SELECTOR) !== null
}

/** The layers of Radix that take the focus and the presses from the page. */
const MODAL_LAYER_SELECTOR = ['dialog', 'alertdialog', 'menu', 'listbox']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(', ')

/**
 * Tells whether a dialog, a menu or a list of options of Radix is open, which
 * leaves everything outside of it without the focus and without presses. A
 * layer that would open there could not be used. Called by
 * {@link CommandPalette} before ⌘K opens it.
 *
 * Unlike {@link isOverlayOpen} it leaves out the Add Repositories panel, which
 * lets the focus go, and a dialog that is on its way out.
 *
 * @returns Whether one of them is open.
 * @example
 * // Rename Board is open
 * isModalLayerOpen() // => true
 * // The Add Repositories panel is open
 * isModalLayerOpen() // => false
 */
export function isModalLayerOpen(): boolean {
  return document.querySelector(MODAL_LAYER_SELECTOR) !== null
}
