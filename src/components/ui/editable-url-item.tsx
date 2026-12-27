/**
 * EditableUrlItem Component
 *
 * Inline editable URL item with pen icon trigger, following Comment-style UX.
 *
 * Features:
 * - Display mode: Clickable URL link with tooltip
 * - Edit mode: Input field with save/delete buttons
 * - Pen icon triggers edit (URL click opens link in new tab)
 * - Each key goes to the list: Save has the typed address, wherever the focus is
 * - Delete with undo toast (8s duration)
 * - Save success animation
 * - Protocol whitelist (http/https only)
 * - WCAG 2.1 AA compliant (44px touch targets, aria-live)
 *
 * @see Spec: spec_project_info_url_list (Serena memory)
 */

'use client'

import { Check, Pencil, X } from 'lucide-react'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  LinkTypeCombobox,
  type UserPresetOption,
} from '@/components/ui/link-type-combobox'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useEditableUrl } from '@/hooks/ui/useEditableUrl'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { COARSE_HIT_TARGET_CLASS } from '@/lib/constants/touch-target'
import { cn } from '@/lib/utils'

export interface ProjectLink {
  type: string
  url: string
}

export interface EditableUrlItemProps {
  /** The link data */
  link: ProjectLink
  /** Index for unique IDs and test selectors */
  index: number
  /** Called for each key that is typed into the address */
  onUrlChange: (url: string) => void
  /** Callback when type changes */
  onTypeChange: (type: string) => void
  /** Callback when delete is clicked */
  onDelete: () => void
  /** Callback for undo delete (enables undo toast) */
  onUndoDelete?: () => void
  /** User-defined presets for LinkTypeCombobox */
  userPresets: UserPresetOption[]
  /** Callback when "Add Custom" is clicked in combobox */
  onAddCustomClick: () => void
  /** Disable all interactions */
  disabled?: boolean
  /** Auto-enter edit mode (for newly added items) */
  autoEdit?: boolean
}

/**
 * On a phone the type has a line of its own above the address: beside it, two
 * letters of the address were in view.
 */
const ROW_CLASS = 'flex flex-wrap items-center gap-2 sm:flex-nowrap'
const TYPE_CLASS = 'w-full sm:w-[180px]'

export const EditableUrlItem = memo(function EditableUrlItem({
  link,
  index,
  onUrlChange,
  onTypeChange,
  onDelete,
  onUndoDelete,
  userPresets,
  onAddCustomClick,
  disabled = false,
  autoEdit = false,
}: EditableUrlItemProps) {
  const {
    isEditing,
    error,
    isAddressValid,
    showSaveSuccess,
    announcement,
    inputRef,
    penButtonRef,
    handleInputChange,
    handleSave,
    handleEditStart,
    handleKeyDown,
    handleRowBlur,
    handleRowMouseDown,
    handleDelete,
  } = useEditableUrl({
    link,
    onUrlChange,
    onDelete,
    onUndoDelete,
    autoEdit,
  })

  return (
    <div className="space-y-1">
      {/* Single consolidated live region */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>

      {isEditing ? (
        <div
          className={ROW_CLASS}
          onBlur={handleRowBlur}
          onMouseDown={handleRowMouseDown}
        >
          <LinkTypeCombobox
            className={TYPE_CLASS}
            value={link.type}
            onValueChange={onTypeChange}
            userPresets={userPresets}
            onAddCustomClick={onAddCustomClick}
            focusAfterPickRef={inputRef}
            disabled={disabled}
          />

          <Label htmlFor={`url-input-${index}`} className="sr-only">
            {link.type || 'Link'} URL
          </Label>

          <Input
            ref={inputRef}
            id={`url-input-${index}`}
            type="url"
            value={link.url}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="https://example.com"
            className={cn('min-w-0 flex-1', error && 'border-destructive')}
            disabled={disabled}
            data-testid={`url-input-${index}`}
            aria-invalid={!!error}
            aria-describedby={error ? `url-error-${index}` : undefined}
          />

          <Button
            variant="ghost"
            size="icon"
            className={`${COARSE_HIT_TARGET_CLASS} shrink-0`}
            onClick={handleSave}
            onPointerDown={(e) => e.stopPropagation()}
            // By the text, not by the message, which comes 300 ms later: Tab
            // would skip this button and end on Delete
            disabled={!isAddressValid}
            data-testid={`url-save-${index}`}
            aria-label="Save URL"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className={`${COARSE_HIT_TARGET_CLASS} shrink-0`}
            onClick={handleDelete}
            onPointerDown={(e) => e.stopPropagation()}
            disabled={disabled}
            data-testid={`url-delete-${index}`}
            aria-label={`Delete ${link.type || 'link'}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className={ROW_CLASS}>
          <LinkTypeCombobox
            className={TYPE_CLASS}
            value={link.type}
            onValueChange={onTypeChange}
            userPresets={userPresets}
            onAddCustomClick={onAddCustomClick}
            disabled={disabled}
          />

          {link.url ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      // relative: the text for screen readers stands after the
                      // address, and is cut off with it
                      `${LINK_TEXT_CLASS} relative min-w-0 flex-1 truncate text-base hover:underline`,
                      'max-w-75 sm:max-w-100 lg:max-w-none',
                      showSaveSuccess && 'text-success animate-pulse',
                    )}
                    data-testid={`url-link-${index}`}
                  >
                    {link.url}
                    <span className="sr-only"> (opens in new tab)</span>
                  </a>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-lg">
                  <p className="text-xs break-all">{link.url}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <p className="text-muted-foreground flex-1 text-sm italic">
              No URL set
            </p>
          )}

          <Button
            ref={penButtonRef}
            variant="ghost"
            size="icon"
            className={`${COARSE_HIT_TARGET_CLASS} shrink-0`}
            onClick={handleEditStart}
            onPointerDown={(e) => e.stopPropagation()}
            disabled={disabled}
            data-testid={`url-edit-${index}`}
            aria-label={`Edit ${link.type || 'link'} URL`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className={`${COARSE_HIT_TARGET_CLASS} shrink-0`}
            onClick={handleDelete}
            onPointerDown={(e) => e.stopPropagation()}
            disabled={disabled}
            data-testid={`url-delete-${index}`}
            aria-label={`Delete ${link.type || 'link'}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <FormError id={`url-error-${index}`} testId="url-error" message={error} />
    </div>
  )
})

EditableUrlItem.displayName = 'EditableUrlItem'
