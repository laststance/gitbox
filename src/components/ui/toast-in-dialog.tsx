/**
 * Toasts Beside A Modal Dialog
 *
 * A modal dialog shuts the page behind it: no press reaches it, the keyboard
 * focus cannot leave the dialog, and a press outside closes the dialog. A
 * toast is drawn above the dialog and often says what the user has to do next
 * ("Reload page", "Undo"), so it must stay usable. What a dialog has to do
 * for that is here, and `DialogContent` and `AlertDialogContent` do it for
 * every dialog of the app.
 *
 * The other half is in `ThemedToaster`: its toasts take presses although
 * Radix takes them from the whole page (`pointer-events` on `<body>`), and
 * they give the keyboard focus back.
 */

'use client'

import { useFocusScopeBranch } from '@radix-ui/react-focus-scope'
import { memo, useSyncExternalStore } from 'react'

import { TOASTER_ID } from '@/lib/constants/toast'

/** The element all toasts are in. */
const findToaster = (): HTMLElement | null =>
  document.getElementById(TOASTER_ID)

/** Nothing tells when the toaster comes. React looks again after a render. */
const subscribeToNothing = (): (() => void) => () => undefined

/**
 * Whether an event started on a toast.
 *
 * An element that is gone counts as one. Radix tells a dialog about a touch
 * outside with the next click, and a toast that was swiped away sends none:
 * the next click could be Enter in a field, long after the toast has left.
 * What else can be pressed around a modal dialog, its dimmed page, stays as
 * long as the dialog.
 *
 * @param event - An event of the page, or the one Radix makes of it.
 * @returns `true` for a toast, also one that has left since; `false` for
 *   everything else on the page.
 * @example
 * // A press on "Undo" of a toast, while a dialog is open
 * isFromToast(event) // => true
 */
export function isFromToast(event: Event): boolean {
  if (!(event.target instanceof Node)) return false
  return !event.target.isConnected || !!findToaster()?.contains(event.target)
}

/**
 * Leaves presses on a toast, and Escape on one, to the toast.
 *
 * Radix closes a dialog for both. A press on a toast is none on the page, and
 * Escape there leaves the toast: the focus goes back to where it was in the
 * dialog, which Sonner does when its toasts lose the focus.
 *
 * Called by `DialogContent` and `AlertDialogContent` with the handler their
 * caller passed. That one hears of every other event.
 *
 * @param handler - What the caller of the dialog does with the event.
 * @returns The handler to give to Radix.
 * @example
 * <DialogPrimitive.Content
 *   onEscapeKeyDown={exceptOnToasts(onEscapeKeyDown)}
 *   onInteractOutside={exceptOnToasts(onInteractOutside)}
 * />
 */
export function exceptOnToasts<TEvent extends Event>(
  handler: ((event: TEvent) => void) | undefined,
): (event: TEvent) => void {
  return (event): void => {
    if (!isFromToast(event)) {
      handler?.(event)
      return
    }
    event.preventDefault()
    const { activeElement } = document
    if (event.type === 'keydown' && activeElement instanceof HTMLElement) {
      activeElement.blur()
    }
  }
}

/**
 * Lets the keyboard focus go from a dialog to the toasts and back: Alt+T, the
 * key of the toast library, leads there. Without it the focus trap of the
 * dialog takes the focus back at once.
 *
 * Draws nothing. Rendered inside the content of every dialog, because the
 * trap of a dialog is told by its children, as by the menus in it.
 *
 * @example
 * <DialogPrimitive.Content>
 *   {children}
 *   <ToastFocusBranch />
 * </DialogPrimitive.Content>
 */
export const ToastFocusBranch = memo(function ToastFocusBranch(): null {
  // Not read once at the first render: a dialog that is open when the page
  // loads is drawn together with the toaster, before it is on the page
  const toaster = useSyncExternalStore(
    subscribeToNothing,
    findToaster,
    () => null,
  )
  useFocusScopeBranch(toaster)
  return null
})
