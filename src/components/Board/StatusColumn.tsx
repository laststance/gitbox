'use client'

import { GripVertical, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import type React from 'react'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ICON_TRIGGER_CLASS } from '@/lib/constants/touch-target'
import type { StatusListDomain } from '@/lib/models/domain'
import type { StatusListId } from '@/lib/types/brands'

import { ColumnCards, type ColumnCardsProps } from './ColumnCards'

interface StatusColumnProps extends ColumnCardsProps {
  onEditStatus?: (status: StatusListDomain) => void
  onDeleteStatus?: (statusId: StatusListId) => void
  /** Drag attributes from SortableColumn, for the handle */
  dragAttributes?: React.HTMLAttributes<HTMLElement>
  /**
   * Drag listeners from SortableColumn. The handle takes them all, the rest
   * of the header the mouse and the finger. Without them there is no handle
   */
  dragListeners?: React.DOMAttributes<HTMLElement>
}

/**
 * Status Column Component
 *
 * A column representing a status list in the Kanban board.
 * - Displays status title and color indicator
 * - Contains draggable repository cards ({@link ColumnCards})
 * - Column actions (add card, edit, delete)
 * - Acts as droppable for cards from other columns
 *
 * A board with one column is drawn without it: {@link CardGrid}.
 */
export const StatusColumn = memo<StatusColumnProps>(
  ({
    status,
    cards,
    onEditStatus,
    onDeleteStatus,
    dragAttributes,
    dragListeners,
    ...columnCards
  }) => {
    // The keys belong to the handle, which is what they focus
    const { onKeyDown: _onKeyDown, ...pressListeners } = dragListeners ?? {}

    return (
      <div
        // flex-1: as high as the lane, so that the name of a short or an
        // empty column stays in sight as long as the lane does
        className="flex flex-1 flex-col"
        data-testid={`status-column-${status.id}`}
        // Read by card-focus-target.ts: the cards of one column are neighbors
        data-status-column-id={status.id}
      >
        {/* Column header. The whole of it is held to drag the column with a
            mouse or a finger. It has no role: a button must not hold a
            heading and another button */}
        <div
          {...pressListeners}
          data-testid="column-header"
          // sticky: a column of sixty cards is many screens high, and its
          // name has to stay in sight. The negative margins reach over the
          // padding of the column (SortableColumn), so that no card shows
          // around the name while it scrolls by.
          className="group/column-header bg-column compact:-mx-3 compact:-mt-3 compact:px-3 compact:pt-2 compact:pb-1 sticky top-0 z-10 -mx-4 -mt-4 flex cursor-grab touch-manipulation items-center justify-between rounded-t-xl px-4 pt-3 pb-2 active:cursor-grabbing"
        >
          {dragListeners && (
            // It stands in the padding beside the color and takes no room
            // from the name. A mouse sees it over the header, the keyboard on
            // it, a finger always
            <button
              type="button"
              {...dragAttributes}
              {...dragListeners}
              className="text-muted-foreground focus-visible:ring-ring compact:w-3 absolute left-0 flex h-6 w-4 cursor-grab items-center justify-center rounded-sm transition-opacity group-hover/column-header:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-hidden active:cursor-grabbing pointer-fine:opacity-0"
              aria-label={`Drag to reorder ${status.title} column, ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}. Use arrow keys to move in any direction.`}
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}
          <div className="flex min-w-0 items-center gap-2">
            {status.color && (
              <div
                // shrink-0: beside a title that gives way the dot would give
                // way too, down to 3px of its 12px
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: status.color }}
              />
            )}
            {/* wrap-anywhere: a column name without a space has no place to
                break. The title could not get narrower than that one word
                and pushed "Column options" out of the column, where the
                mouse does not reach it. Now the word breaks where the line
                ends. */}
            <h2 className="text-muted-foreground text-sm font-medium wrap-anywhere">
              {status.title}
            </h2>
            <span
              className="text-muted-foreground text-xs tabular-nums"
              data-testid="column-card-count"
            >
              {cards.length}
              <span className="sr-only">
                {cards.length === 1 ? ' card' : ' cards'}
              </span>
            </span>
          </div>
          {/* -mr-2.5: the three dots end at the right edge of the cards, as the
              color begins at their left edge. The button reaches 10px into
              the padding of the column. */}
          <div className="-mr-2.5 flex items-center gap-1">
            {/* Column Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={`hover:bg-foreground/10 ${ICON_TRIGGER_CLASS}`}
                  aria-label="Column options"
                  data-testid="column-options-trigger"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {onEditStatus && (
                  <DropdownMenuItem onClick={() => onEditStatus(status)}>
                    <Pencil className="h-4 w-4" />
                    Edit Column
                  </DropdownMenuItem>
                )}
                {onEditStatus && onDeleteStatus && <DropdownMenuSeparator />}
                {onDeleteStatus && (
                  <DropdownMenuItem
                    onClick={() => onDeleteStatus(status.id)}
                    className="text-destructive focus:text-destructive focus:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Column
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <ColumnCards
          {...columnCards}
          layout="column"
          status={status}
          cards={cards}
        />
      </div>
    )
  },
)

StatusColumn.displayName = 'StatusColumn'
