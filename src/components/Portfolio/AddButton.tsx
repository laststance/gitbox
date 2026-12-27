import { Plus } from 'lucide-react'
import { memo, type ComponentProps } from 'react'

import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { cn } from '@/lib/utils'

/**
 * A button for something that is not there yet: "Set next action", "Add
 * deploy", "Add link". It reads like the links beside it, and the plus tells
 * it from plain text in the themes whose link color is that of the text.
 *
 * Rendered by {@link CockpitCard} and {@link NoteAndLinks}.
 *
 * @example
 * <AddButton onClick={openNote}>Add link</AddButton>
 */
export const AddButton = memo(function AddButton({
  className,
  children,
  ...props
}: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        LINK_TEXT_CLASS,
        'focus-visible:ring-link min-h-6 rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11',
        className,
      )}
      {...props}
    >
      {/* Inline: as a flex item it would set the baseline, not the words */}
      <Plus className="mr-1 inline size-3.5 align-[-0.125em]" aria-hidden />
      {children}
    </button>
  )
})
