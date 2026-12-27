'use client'

import { useDraggable } from '@dnd-kit/core'
import { GripVertical } from 'lucide-react'
import { memo } from 'react'

import { COARSE_HIT_TARGET_AFTER_CLASS } from '@/lib/constants/touch-target'
import { cn } from '@/lib/utils'

import type { FocusCardDragData } from './focus-board-drag'
import { FocusCard, type FocusCardProps } from './FocusCard'

interface DraggableFocusCardProps extends FocusCardProps {
  /** The column it stands in, which a screen reader is told. */
  columnName: string
}

/**
 * A card of Focus Board with the handle it is dragged by.
 *
 * Only the handle picks it up: a finger on the card scrolls the page. The
 * card itself is not drawn again while another one is dragged, because
 * nothing of dnd-kit is passed on to it. Rendered by {@link FocusColumn}.
 * {@link useFocusFollowsCard} finds it by `data-repository-id`.
 *
 * @example
 * <DraggableFocusCard columnName="Now" repository={repository} {...cardProps} />
 */
export const DraggableFocusCard = memo(function DraggableFocusCard({
  columnName,
  ...cardProps
}: DraggableFocusCardProps) {
  const { id, fullName } = cardProps.repository
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } =
    useDraggable({
      id,
      data: { fullName, columnName } satisfies FocusCardDragData,
    })

  return (
    <li
      ref={setNodeRef}
      data-repository-id={id}
      className={cn('relative', isDragging && 'opacity-40')}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        data-card-control="handle"
        aria-label={`Move ${fullName}`}
        // A drag by keyboard listens on the whole page: a space that is typed
        // into the search would drop the card
        onBlur={isDragging ? cancelKeyboardDrag : undefined}
        // touch-none: a finger on the handle drags and does not scroll
        className={cn(
          COARSE_HIT_TARGET_AFTER_CLASS,
          'text-muted-foreground hover:text-foreground focus-visible:ring-link absolute top-2 right-2 z-10 flex size-8 cursor-grab touch-none scroll-mt-16 scroll-mb-24 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing',
        )}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <FocusCard {...cardProps} />
    </li>
  )
})

/**
 * Ends a drag as Escape does. dnd-kit has no function for it and reads the
 * `code` alone; without a `key` no layer takes it for an Escape of its own.
 */
function cancelKeyboardDrag(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
}
