/**
 * Rename Board Dialog
 *
 * A dialog for renaming a board with inline validation.
 * Uses useActionState for form handling with server-side validation.
 */

'use client'

import { memo, useActionState, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { renameBoardAction, type RenameBoardState } from '@/lib/actions/board'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import { pendingButtonLabel } from '@/lib/utils/pending-button-label'
import { readSaveAnswer } from '@/lib/utils/report-broken-save'
import { BOARD_NAME_MAX_LENGTH } from '@/lib/validations/board'

interface RenameBoardDialogProps {
  /** Whether the dialog is open */
  isOpen: boolean
  /** Callback when dialog is closed */
  onClose: () => void
  /** Callback when rename succeeds (for optimistic update) */
  onRenameSuccess: (newName: string) => void
  /** Board ID to rename */
  boardId: string
  /** Current board name */
  currentName: string
  /** Where the keyboard focus goes when the dialog has closed */
  onCloseAutoFocus?: (event: Event) => void
}

const initialState: RenameBoardState = {}

/**
 * Rename Board Dialog
 *
 * Displays a form dialog for renaming a board.
 * Uses useActionState for form handling and shows validation errors inline.
 *
 * @example
 * <RenameBoardDialog
 *   isOpen={isRenameOpen}
 *   onClose={() => setIsRenameOpen(false)}
 *   onRenameSuccess={(newName) => updateBoardName(boardId, newName)}
 *   boardId="board-123"
 *   currentName="My Board"
 * />
 */
export const RenameBoardDialog = memo(function RenameBoardDialog({
  isOpen,
  onClose,
  onRenameSuccess,
  boardId,
  currentName,
  onCloseAutoFocus,
}: RenameBoardDialogProps) {
  const [state, formAction, isPending] = useActionState(
    async (previousState: RenameBoardState, formData: FormData) => {
      const result = await readSaveAnswer(
        renameBoardAction(previousState, formData),
        'Failed to rename board',
        'renameBoardAction',
      )
      // The dialog stays open with the name that was typed
      if (!result) return initialState
      // Notify the parent from the completed user action, once per successful submission.
      if (result.success && result.newName) {
        toast.success('Board renamed', {
          description: `Board renamed to "${result.newName}".`,
        })
        onRenameSuccess(result.newName)
        onClose()
      }
      return result
    },
    initialState,
  )

  // Local state for character count display
  // Re-initialize when currentName changes (key prop pattern alternative)
  const [name, setName] = useState(currentName)
  const [lastCurrentName, setLastCurrentName] = useState(currentName)

  // Pattern: Sync state from props without useEffect
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  if (currentName !== lastCurrentName) {
    setLastCurrentName(currentName)
    setName(currentName)
  }

  const charCount = name.length
  const isNearLimit = charCount >= BOARD_NAME_MAX_LENGTH - 10
  const hasError = state.errors?.name && state.errors.name.length > 0
  const charCountClass = isNearLimit
    ? `text-sm ${NEAR_LIMIT_COUNTER_TEXT_CLASS}`
    : 'text-muted-foreground text-sm'

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="sm:max-w-100"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>Rename Board</DialogTitle>
          <DialogDescription>
            Enter a new name for this board.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="boardId" value={boardId} />

          <div className="space-y-2">
            <Input
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Board name"
              maxLength={BOARD_NAME_MAX_LENGTH}
              aria-invalid={hasError}
              aria-describedby={hasError ? 'name-error' : 'name-char-count'}
              autoFocus
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              data-form-type="other"
            />

            <div className="flex items-center justify-between">
              {hasError ? (
                <FormError id="name-error" message={state.errors?.name?.[0]} />
              ) : (
                <span />
              )}
              <p id="name-char-count" className={charCountClass}>
                {charCount}/{BOARD_NAME_MAX_LENGTH}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || name.trim() === ''}
              aria-label={`Rename board to ${name}`}
            >
              {pendingButtonLabel(isPending, 'Rename', 'Renaming…')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
})
