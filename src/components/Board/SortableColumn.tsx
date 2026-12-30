'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type React from 'react'
import { memo } from 'react'

import type { CommentData } from '@/lib/actions/project-info'
import type {
  StatusListDomain,
  RepoCardForRedux,
  V1Plan,
  V1PlanAction,
} from '@/lib/models/domain'
import type { CommentColor } from '@/lib/supabase/types'
import type { CardDisplaySettings } from '@/lib/types/board-settings'
import type { RepoCardId, StatusListId } from '@/lib/types/brands'

import { COLUMN_DRAG_TYPE } from './ColumnCards'
import { StatusColumn } from './StatusColumn'

// Re-export so existing consumers (useKanbanDnD) keep working.
export { COLUMN_DRAG_TYPE }

/**
 * The surface of a column. Its fill tells it from the page and from its
 * cards; the border only shows for a user who asks for more contrast.
 * Shared by {@link SortableColumn} and {@link RestingColumn}, which take each
 * other's place when the page has mounted.
 */
const COLUMN_SURFACE_CLASS =
  'bg-column contrast-more:border-border flex w-full flex-col rounded-xl border border-transparent'

interface SortableColumnProps {
  status: StatusListDomain
  cards: RepoCardForRedux[]
  /** Map of cardId → comment data (text + color) from projectinfo */
  comments?: Record<string, CommentData>
  /** Card display settings from board.settings */
  cardDisplaySettings?: CardDisplaySettings
  /** Callback when card is moved to another board */
  onMoveToBoard?: (id: RepoCardId) => void
  /** Callback when Note button is clicked (opens unified NoteModal) */
  onNote?: (id: RepoCardId) => void
  /** Read this card's repository from GitHub and rewrite its snapshot. */
  onRefresh?: (id: RepoCardId) => void
  /** Callback when repository is removed from board */
  onRemove?: (id: RepoCardId) => void
  /** Callback when comment is updated (for optimistic updates) */
  onCommentChange?: (cardId: RepoCardId, newComment: string) => Promise<boolean>
  /** Callback when comment color is changed */
  onCommentColorChange?: (cardId: RepoCardId, color: CommentColor) => void
  /** Callback when comment is deleted */
  onCommentDelete?: (cardId: RepoCardId) => void
  /** Callback when the comment of a card is hidden or shown */
  onCommentVisibilityChange?: (
    cardId: RepoCardId,
    showComment: boolean | null,
  ) => void
  /** Map of cardId → v1 plan of its repository, `null` without one */
  v1Plans?: Record<string, V1Plan | null>
  /** Cards whose v1 plan has a change on its way */
  pendingV1PlanCardIds?: ReadonlySet<string>
  /** Callback when the v1 plan of a card is changed on it */
  onV1PlanAction?: (
    cardId: RepoCardId,
    action: V1PlanAction,
    shownPlan?: V1Plan,
  ) => void
  /** Callback when the v1 plan of a card is to be added or edited */
  onEditV1Plan?: (cardId: RepoCardId) => void
  /** Map of cardId → saved websites of its repository; the title opens the first */
  websiteLinks?: Record<string, string[]>
  /** Callback when the website of a card is to be set */
  onSetWebsite?: (cardId: RepoCardId) => void
  onEditStatus?: (status: StatusListDomain) => void
  onDeleteStatus?: (statusId: StatusListId) => void
  onAddCard?: (statusId: StatusListId, opener?: HTMLElement) => void
  /** CSS Grid positioning style (gridRow, gridColumn) */
  gridStyle?: React.CSSProperties
}

/**
 * Sortable Column Component
 *
 * Wraps StatusColumn with @dnd-kit useSortable hook to enable
 * column reordering via drag & drop in a 2D grid layout.
 *
 * Features:
 * - Full 2D drag support (horizontal and vertical movement)
 * - Visual feedback during drag (opacity, scale, shadow)
 * - Drop zone indicator (ring effect when hovering)
 * - Smooth CSS transitions for drop animation
 * - Maintains card DnD functionality within columns
 *
 * @example
 * <SortableColumn
 *   status={statusList}
 *   cards={columnCards}
 *   onEditStatus={handleEditStatus}
 * />
 */
export const SortableColumn = memo<SortableColumnProps>(
  ({
    status,
    cards,
    comments,
    cardDisplaySettings,
    onMoveToBoard,
    onNote,
    onRefresh,
    onRemove,
    onCommentChange,
    onCommentColorChange,
    onCommentDelete,
    onCommentVisibilityChange,
    v1Plans,
    pendingV1PlanCardIds,
    onV1PlanAction,
    onEditV1Plan,
    websiteLinks,
    onSetWebsite,
    onEditStatus,
    onDeleteStatus,
    onAddCard,
    gridStyle,
  }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
      isOver,
    } = useSortable({
      id: status.id,
      data: {
        type: COLUMN_DRAG_TYPE,
        status,
      },
    })

    // Combine dnd-kit transform with grid positioning
    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition,
      ...gridStyle,
    }

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`${COLUMN_SURFACE_CLASS} transition-[transform,opacity,box-shadow] duration-200 ${isDragging ? 'z-50 scale-[1.02] opacity-50 shadow-2xl' : ''} ${isOver && !isDragging ? 'ring-primary ring-2 ring-offset-2' : ''} `}
        data-testid={`sortable-column-${status.id}`}
        // Read by measureDraggable
        data-column-lane
      >
        {/* StatusColumn renders the column content with draggable header */}
        <div className="compact:p-3 flex flex-1 flex-col p-4">
          <StatusColumn
            status={status}
            cards={cards}
            comments={comments}
            cardDisplaySettings={cardDisplaySettings}
            onMoveToBoard={onMoveToBoard}
            onNote={onNote}
            onRefresh={onRefresh}
            onRemove={onRemove}
            onCommentChange={onCommentChange}
            onCommentColorChange={onCommentColorChange}
            onCommentDelete={onCommentDelete}
            onCommentVisibilityChange={onCommentVisibilityChange}
            v1Plans={v1Plans}
            pendingV1PlanCardIds={pendingV1PlanCardIds}
            onV1PlanAction={onV1PlanAction}
            onEditV1Plan={onEditV1Plan}
            websiteLinks={websiteLinks}
            onSetWebsite={onSetWebsite}
            onEditStatus={onEditStatus}
            onDeleteStatus={onDeleteStatus}
            onAddCard={onAddCard}
            dragAttributes={attributes}
            dragListeners={listeners}
          />
        </div>
      </div>
    )
  },
)

SortableColumn.displayName = 'SortableColumn'

/**
 * A column before drag-and-drop is attached.
 *
 * The server and the first client render use this. {@link SortableColumn}
 * takes over once the page has mounted. dnd-kit's description id is counted
 * in the server process, so a column that is already sortable would not match
 * the browser and hydration would throw the board away.
 */
export const RestingColumn = memo<SortableColumnProps>(
  ({ status, gridStyle, ...column }) => {
    return (
      <div
        style={gridStyle}
        className={COLUMN_SURFACE_CLASS}
        data-testid={`sortable-column-${status.id}`}
      >
        <div className="compact:p-3 flex flex-1 flex-col p-4">
          <StatusColumn {...column} status={status} resting />
        </div>
      </div>
    )
  },
)

RestingColumn.displayName = 'RestingColumn'
