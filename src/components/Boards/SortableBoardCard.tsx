/**
 * Sortable Board Card Component
 *
 * Wraps BoardCard with @dnd-kit useSortable hook to enable
 * board reordering via drag & drop on the /boards page.
 *
 * Uses a drag handle (GripVertical icon) to avoid conflicts
 * with BoardCard's interactive elements (Link, Star, DropdownMenu).
 */

'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { memo } from 'react'

import { COARSE_HIT_TARGET_AFTER_CLASS } from '@/lib/constants/touch-target'
import type { Tables } from '@/lib/supabase/types'

import { BoardCard } from './BoardCard'
import type { BoardSummary } from './summarize-boards'

type Board = Tables<'board'>

interface SortableBoardCardProps {
  board: Board
  /** What is on the board, passed on to {@link BoardCard} */
  summary?: BoardSummary
  onRename: (boardId: string, newName: string) => void
  onDelete: (boardId: string) => void
  onToggleFavorite?: (boardId: string, isFavorite: boolean) => void
}

/**
 * Sortable wrapper for BoardCard with drag handle.
 *
 * The drag handle approach is used instead of full-card drag because
 * BoardCard contains interactive elements (Link, Star, DropdownMenu)
 * that would conflict with drag gestures.
 *
 * @example
 * <SortableContext items={boardIds} strategy={rectSortingStrategy}>
 *   {boards.map(board => (
 *     <SortableBoardCard key={board.id} board={board} ... />
 *   ))}
 * </SortableContext>
 */
export const SortableBoardCard = memo(function SortableBoardCard({
  board,
  summary,
  onRename,
  onDelete,
  onToggleFavorite,
}: SortableBoardCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: board.id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group/sortable relative ${isDragging ? 'z-50 scale-[1.02] opacity-50 shadow-2xl' : ''} ${isOver && !isDragging ? 'ring-primary ring-2 ring-offset-2' : ''} transition-[transform,opacity,box-shadow] duration-200`}
      data-testid={`sortable-board-card-${board.id}`}
    >
      {/* Drag handle, in the padding at the left edge of the card: the card
          begins where the title of the page begins. It shows on hover and
          when the keyboard is on it. A touch screen has no hover, so there it
          always shows: it covers a part of the link below it. */}
      <button
        type="button"
        className={`${COARSE_HIT_TARGET_AFTER_CLASS} text-muted-foreground hover:text-foreground focus-visible:ring-ring compact:w-4 absolute top-1/2 left-0 z-20 flex h-8 w-6 -translate-y-1/2 cursor-grab items-center justify-center rounded-md opacity-0 transition-opacity group-hover/sortable:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing pointer-coarse:opacity-100`}
        aria-label={`Drag to reorder ${board.name}`}
        data-testid={`drag-handle-${board.id}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <BoardCard
        board={board}
        summary={summary}
        onRename={onRename}
        onDelete={onDelete}
        onToggleFavorite={onToggleFavorite}
      />
    </div>
  )
})
