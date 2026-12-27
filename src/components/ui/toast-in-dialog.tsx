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
 * Radix takes them from the whole page (`pointer-events` on `<body>`).
 */

'use client'

import { useFocusScopeBranch } from '@radix-ui/react-focus-scope'
import { useEffect, useSyncExternalStore } from 'react'

import { TOASTER_ID } from '@/lib/constants/toast'

/** The element all toasts are in. */
const findToaster = (): HTMLElement | null =>
  document.getElementById(TOASTER_ID)

/** Nothing tells when the toaster comes. React looks again after a render. */
const subscribeToNothing = (): (() => void) => () => undefined

/**
 * Whether an event started on a toast.
 *
 * @param event - An event of the page, or the one Radix makes of it.
 * @example
 * // A press on "Undo" of a toast, while a dialog is open
 * isFromToast(event) // => true
 */
export function isFromToast(event: Event): boolean {
  return event.target instanceof Node && !!findToaster()?.contains(event.target)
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
export function ToastFocusBranch(): null {
  // Not read once at the first render: a dialog that is open when the page
  // loads is drawn together with the toaster, before it is on the page
  const toaster = useSyncExternalStore(
    subscribeToNothing,
    findToaster,
    () => null,
  )
  useFocusScopeBranch(toaster)
  useFocusBackFromToasts(toaster)
  return null
}

/**
 * Gives the focus back to the dialog when the toast that had it is gone.
 *
 * Sonner does so once its last toast has left. "Undo" is answered with a toast
 * of its own, so the list stays, and the focus fell on the page behind the
 * dialog with the button that was pressed. Called by {@link ToastFocusBranch}.
 *
 * @param toaster - The element all toasts are in.
 */
function useFocusBackFromToasts(toaster: HTMLElement | null): void {
  useEffect(() => {
    if (!toaster) return undefined
    let lastFocusedInDialog: HTMLElement | null = null
    const rememberOrigin = ({ relatedTarget }: FocusEvent): void => {
      if (
        relatedTarget instanceof HTMLElement &&
        !toaster.contains(relatedTarget)
      ) {
        lastFocusedInDialog = relatedTarget
      }
    }
    const observer = new MutationObserver(() => {
      // Else Sonner gave it back, or the user has gone on
      if (document.activeElement === document.body) lastFocusedInDialog?.focus()
    })
    toaster.addEventListener('focusin', rememberOrigin)
    observer.observe(toaster, { childList: true, subtree: true })
    return (): void => {
      toaster.removeEventListener('focusin', rememberOrigin)
      observer.disconnect()
    }
  }, [toaster])
}
