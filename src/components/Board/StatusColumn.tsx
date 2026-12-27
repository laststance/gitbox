'use client'

import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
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
  /** Drag attributes from SortableColumn for column reordering */
  dragAttributes?: React.HTMLAttributes<HTMLDivElement>
  /** Drag listeners from SortableColumn for column reordering */
  dragListeners?: React.DOMAttributes<HTMLDivElement>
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
    return (
      <div
        // flex-1: as high as the lane, so that the name of a short or an
        // empty column stays in sight as long as the lane does
        className="flex flex-1 flex-col"
        data-testid={`status-column-${status.id}`}
        // Read by card-focus-target.ts: the cards of one column are neighbors
        data-status-column-id={status.id}
      >
        {/* Draggable Column Header */}
        <div
          {...dragAttributes}
          {...dragListeners}
          // sticky: a column of sixty cards is many screens high, and its
          // name has to stay in sight. The negative margins reach over the
          // padding of the column (SortableColumn), so that no card shows
          // around the name while it scrolls by.
          className="bg-column compact:-mx-3 compact:-mt-3 compact:px-3 compact:pt-2 compact:pb-1 sticky top-0 z-10 -mx-4 -mt-4 flex cursor-grab touch-manipulation items-center justify-between rounded-t-xl px-4 pt-3 pb-2 active:cursor-grabbing"
          aria-label={`Drag to reorder ${status.title} column, ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}. Use arrow keys to move in any direction.`}
        >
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
