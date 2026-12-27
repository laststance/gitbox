/**
 * Toast Constants
 */

/**
 * How long a toast that carries an action stays, in milliseconds. Sonner
 * shows a toast for 4 seconds by default, which is too short to read it and
 * reach its button, by pointer or through Sonner's keyboard shortcut. Used by
 * the "Undo" toast of a deleted link ({@link useEditableUrl}) and the "Open
 * board" toast of a moved card ({@link MoveToAnotherBoardDialog}).
 */
export const TOAST_WITH_ACTION_DURATION_MS = 8_000

/**
 * Id of the element all toasts are in. {@link ThemedToaster} draws it, and a
 * modal dialog looks for it to leave presses and keys on a toast alone
 * (`src/components/ui/toast-in-dialog.tsx`).
 */
export const TOASTER_ID = 'toaster'
