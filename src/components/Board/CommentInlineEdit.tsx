/**
 * CommentInlineEdit Component
 *
 * Inline editor for RepoCard comments with onBlur auto-save.
 * Phase 4: Inline Edit implementation
 *
 * Features:
 * - Auto-growing textarea
 * - Character counter that warns near the limit and turns red over it
 * - Save/Cancel buttons
 * - Keyboard shortcuts (Enter=save, Esc=cancel)
 * - Auto-save on blur (when focus is lost)
 * - Closes after a click outside of it
 *
 * @see https://github.com/laststance/gitbox/issues/20
 */

'use client'

import { Check } from 'lucide-react'
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import { cn } from '@/lib/utils'
import { COMMENT_MAX_LENGTH } from '@/lib/validations/project-info'

import {
  COMMENT_CARD_COLORS,
  type CommentStyleSettings,
  DEFAULT_COMMENT_STYLE,
} from './CommentDisplay'
import { useClickOutside } from './useClickOutside'

/** Maximum character limit for inline comments (from shared validation) */
const MAX_LENGTH = COMMENT_MAX_LENGTH

/** Options for save callback */
export interface CommentSaveOptions {
  /** Whether to close edit mode after saving (false for auto-save) */
  closeOnSave: boolean
}

interface CommentInlineEditProps {
  /** Initial comment value */
  initialValue: string
  /**
   * Sends the comment. Resolves `true` once the server has stored it, `false`
   * when it was refused or got no answer: the caller says why.
   */
  onSave: (value: string, options: CommentSaveOptions) => Promise<boolean>
  /**
   * Closes the editor without a save: after Escape, or when there is nothing
   * to send
   */
  onCancel: () => void
  /** Maximum character limit */
  maxLength?: number
  /** Style configuration (uses same as CommentDisplay) */
  style?: Partial<CommentStyleSettings>
  /** Custom class name */
  className?: string
  /** Whether to auto-focus the textarea */
  autoFocus?: boolean
}

/**
 * CommentInlineEdit Component
 *
 * Renders an inline editor for comments with save/cancel functionality.
 * Saves automatically on blur (when focus is lost), and closes after a click
 * outside of it. The field stays open for typing while a save is on its way,
 * and typed text stays when that save is refused or gets no answer.
 *
 * @param initialValue - The starting comment value
 * @param onSave - Sends the comment and resolves whether it was stored
 * @param onCancel - Callback when user cancels editing
 * @param maxLength - Character limit (default: 300)
 * @param style - Styling configuration
 * @param autoFocus - Auto-focus textarea on mount (default: true)
 * @returns Inline edit UI with textarea and controls
 *
 * @example
 * <CommentInlineEdit
 *   initialValue="Current comment"
 *   onSave={async (value) => (await updateComment(cardId, value)).success}
 *   onCancel={() => setIsEditing(false)}
 * />
 */
export const CommentInlineEdit = memo<CommentInlineEditProps>(
  ({
    initialValue,
    onSave,
    onCancel,
    maxLength = MAX_LENGTH,
    style = {},
    className,
    autoFocus = true,
  }) => {
    // What was typed and is not stored yet, `null` without it. The editor
    // stays on the page while it is closed: without a draft it shows the
    // comment as it is by now, also one that another tab wrote. A draft stays
    // until the server has stored it, whatever the card shows meanwhile
    const [draft, setDraft] = useState<string | null>(null)
    const editValue = draft ?? initialValue
    const boxRef = useRef<HTMLDivElement>(null)
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    // Ties the counter to the field, so a screen reader reads it with the field
    const counterId = useId()
    const saveCountRef = useRef(0)
    const pendingSaveCountRef = useRef(0)
    // The text of the last save when it was refused or got no answer. After
    // no answer the card goes on showing that text, as if it were stored
    const unstoredTextRef = useRef<string | null>(null)
    // Escape and Enter close the editor, which takes the focus from the field.
    // That blur has nothing to save, and state cannot tell: React puts off
    // the updates of a part it is hiding, so the blur still sees the draft
    const isClosingRef = useRef(false)

    // Merge with default styles
    const mergedStyle = { ...DEFAULT_COMMENT_STYLE, ...style }
    const cardColorClass = COMMENT_CARD_COLORS[mergedStyle.borderColor]

    // Character count helpers
    const charCount = editValue.length
    const warningThreshold = Math.floor(maxLength * 0.9)
    const isOverLimit = charCount > maxLength
    const isWarning = charCount >= warningThreshold && !isOverLimit

    /**
     * Handle save action
     *
     * @param closeOnSave - Whether to close edit mode after saving
     * @returns Promise that resolves when save is complete
     */
    const handleSave = useCallback(
      async (closeOnSave: boolean) => {
        if (isOverLimit) return

        // Don't save if value hasn't changed. Typed text that may not be stored
        // is sent again, although the card shows it
        const mayBeUnstored =
          draft !== null && draft === unstoredTextRef.current
        if (editValue === initialValue && !mayBeUnstored) {
          // The card shows a text while it is being saved. The draft has to
          // outlive that: the server may still refuse it
          if (pendingSaveCountRef.current === 0) setDraft(null)
          if (closeOnSave) {
            onCancel()
          }
          return
        }

        isClosingRef.current = closeOnSave
        saveCountRef.current += 1
        const save = saveCountRef.current
        pendingSaveCountRef.current += 1
        unstoredTextRef.current = null
        const isStored = await onSave(editValue, { closeOnSave })
        pendingSaveCountRef.current -= 1
        const isLastSave = save === saveCountRef.current
        if (!isStored) {
          if (isLastSave) unstoredTextRef.current = editValue
          return
        }
        // Typed on since, or a later save is still on its way: that text is
        // the draft now
        if (isLastSave) {
          setDraft((current) => (current === editValue ? null : current))
        }
        // Show toast only on explicit save (Enter/button), not on blur auto-save
        if (closeOnSave) toast.success('Comment saved')
      },
      [draft, editValue, initialValue, isOverLimit, onSave, onCancel],
    )

    /**
     * Handle cancel action
     * Drops the draft
     */
    const handleCancel = useCallback(() => {
      isClosingRef.current = true
      setDraft(null)
      onCancel()
    }, [onCancel])

    /**
     * Handle keyboard shortcuts
     * - Enter (without Shift) = Save and close
     * - Escape = Cancel
     *
     * IMPORTANT: Stops propagation for ALL keys to prevent dnd-kit's
     * KeyboardSensor from capturing Space/Enter and triggering drag mode.
     * @see https://github.com/laststance/gitbox/issues/XX
     */
    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        // Stop propagation for all keys to prevent dnd-kit from intercepting
        // This is critical for Space key which dnd-kit uses to start drag
        e.stopPropagation()

        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault()
          handleSave(true) // closeOnSave: true
        } else if (e.key === 'Escape') {
          e.preventDefault()
          handleCancel()
        }
      },
      [handleSave, handleCancel],
    )

    /**
     * Handle textarea change
     */
    const handleChange = useCallback(
      (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setDraft(e.target.value)
      },
      [],
    )

    /**
     * Handle blur event - auto-save when focus is lost
     * Skips save if:
     * - Focus moves to the save button, which saves itself
     * - Escape or Enter is closing the editor
     */
    const handleBlur = useCallback(
      (e: React.FocusEvent<HTMLTextAreaElement>) => {
        if (isClosingRef.current) return
        const relatedTarget = e.relatedTarget as HTMLElement | null
        // Skip auto-save if focus is moving to the save button
        if (relatedTarget?.closest('[data-testid="comment-save-btn"]')) {
          return
        }
        // Auto-save on blur (don't close edit mode)
        handleSave(false)
      },
      [handleSave],
    )

    /** The editor is open again: the next blur saves */
    const handleFocus = useCallback(() => {
      isClosingRef.current = false
    }, [])

    // Leaving the field has sent the text by now, so as a rule this only
    // closes. It sends a text that was refused or got no answer once more, and
    // text over the limit keeps the editor open
    useClickOutside(boxRef, () => {
      void handleSave(true)
    })

    // Auto-focus on mount
    /* eslint-disable react-you-might-not-need-an-effect/no-event-handler -- focusing imperatively on mount is a valid effect, not a derived event handler */
    useEffect(() => {
      if (autoFocus && textareaRef.current) {
        textareaRef.current.focus()
        // Place cursor at end
        textareaRef.current.selectionStart = textareaRef.current.value.length
        textareaRef.current.selectionEnd = textareaRef.current.value.length
      }
    }, [autoFocus])
    /* eslint-enable react-you-might-not-need-an-effect/no-event-handler */

    return (
      <div
        ref={boxRef}
        data-testid="comment-inline-edit"
        // Read by may-start-drag.ts: no press in the editor picks the card up,
        // on its field and its button as on its counter and the space around them
        data-no-drag
        className={cn(
          // Container styles matching CommentDisplay - full rounded card
          'rounded-md p-3',
          // Card color from COMMENT_CARD_COLORS (bg + border)
          cardColorClass,
          className,
        )}
      >
        {/* Textarea - isolated from dnd-kit drag events */}
        <Textarea
          ref={textareaRef}
          value={editValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          onFocus={handleFocus}
          placeholder="Add a comment..."
          maxLength={maxLength + 50} // Allow slight overflow for better UX
          aria-invalid={isOverLimit}
          aria-describedby={counterId}
          data-testid="comment-textarea"
          // The text keeps its color over the limit: the destructive red
          // drops to 3.0:1 on the tinted box (Dark). The counter says it.
          className={cn(
            // text-foreground: a textarea takes the color of what it stands in
            'text-foreground min-h-[60px] w-full resize-none border-0 bg-transparent p-0',
            'focus-visible:ring-0 focus-visible:ring-offset-0',
            'text-sm leading-relaxed',
          )}
        />

        {/* Controls row */}
        <div className="mt-2 flex items-center justify-between">
          {/* Character counter. It stands on the comment's tinted box: one
              of eight colors at 20% over the card, 25% under the pointer.
              70% of the foreground passes 4.5:1 on every tint of every
              theme. No warning color does: orange 800 drops to 4.2:1 on the
              hovered primary tint (default theme) and the destructive red to
              3.0:1 (Dark). So the two warning states paint their own
              surface. The padding is there in every state and the negative
              margin takes it back, so the digits stay where they are when
              the state changes. Checked in
              comment-counter-contrast.test.ts. */}
          <span
            id={counterId}
            data-testid="character-counter"
            className={cn(
              '-ml-1.5 rounded px-1.5 py-0.5 text-xs transition-colors',
              isOverLimit &&
                'bg-destructive text-destructive-foreground font-medium',
              isWarning && `bg-background ${NEAR_LIMIT_COUNTER_TEXT_CLASS}`,
              !isOverLimit && !isWarning && 'text-foreground/70',
            )}
          >
            {charCount}/{maxLength}
          </span>

          {/* Save button */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            // The field keeps the focus until the editor closes. Safari gives
            // it to the card, not to a pressed button: the field then saved in
            // silence, and the comment did not get the keyboard back
            onMouseDown={(event) => event.preventDefault()}
            onClick={async () => handleSave(true)}
            disabled={isOverLimit}
            data-testid="comment-save-btn"
            className="text-foreground hover:text-foreground h-7 px-2"
            aria-label="Save comment"
          >
            <Check className="h-4 w-4" />
          </Button>
        </div>
      </div>
    )
  },
)

CommentInlineEdit.displayName = 'CommentInlineEdit'
