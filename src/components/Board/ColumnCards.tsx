'use client'

import { useDroppable } from '@dnd-kit/core'
import {
  rectSortingStrategy,
  SortableContext,
  verticalListSortingStrategy,
  type SortingStrategy,
} from '@dnd-kit/sortable'
import { m, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Plus, Inbox } from 'lucide-react'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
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

import { findTitleUrl } from './find-title-url'
import { RepoCard, RestingRepoCard } from './RepoCard'

/** Marks what dnd-kit drags or drops on as a column; a card has no type. */
export const COLUMN_DRAG_TYPE = 'column'

/**
 * How the cards stand.
 * - `column`: one below the other, inside a column
 * - `board`: side by side over the whole board, which has no other column
 */
type CardLayout = 'column' | 'board'

/** The classes of the element that holds the cards, for each layout. */
const CARD_LIST_CLASS: Record<CardLayout, string> = {
  // -mx-1 and p-1: the padding is for the ring of a drop, and the cards still
  // begin where the name of the column begins
  column: 'compact:space-y-2 -mx-1 space-y-3 rounded-lg p-1',
  // min(280px,100%): one card in a row of a phone, never wider than it
  board:
    'compact:gap-3 grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] items-start gap-4',
}

/** What the cards of one column need, with or without the column around them. */
export interface ColumnCardsProps {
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
  onAddCard?: (statusId: StatusListId, opener?: HTMLElement) => void
  /**
   * The server and the first client render. Cards are not draggable yet:
   * dnd-kit's description id is a process-wide counter, so the server's
   * HTML would not match the browser.
   */
  resting?: boolean
}

/** Where the cards move while one is dragged over them, for each layout. */
const SORTING_STRATEGY: Record<CardLayout, SortingStrategy> = {
  column: verticalListSortingStrategy,
  // Without the scale: cards differ in height, and one that takes the place
  // of a taller card would be stretched to it
  board: (positions) => {
    const transform = rectSortingStrategy(positions)
    return transform && { ...transform, scaleX: 1, scaleY: 1 }
  },
}

/**
 * The cards of one column and the button that adds to them.
 *
 * Rendered by {@link StatusColumn} under the name of the column, and by
 * {@link CardGrid} for a board that is drawn without a column. The drag, the
 * undo and the saves are the same for both: a card is moved inside its
 * column, or to another one when there is one.
 *
 * @param layout - See {@link CardLayout}.
 * @example
 * <ColumnCards layout="column" status={status} cards={cards} onAddCard={onAddCard} />
 */
export const ColumnCards = memo<ColumnCardsProps & { layout: CardLayout }>(
  ({
    layout,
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
    onAddCard,
    resting = false,
  }) => {
    const prefersReducedMotion = useReducedMotion()
    const cardIds = cards.map((c) => c.id)

    // Make the column a droppable target for cards
    const { setNodeRef, isOver } = useDroppable({
      id: `droppable-${status.id}`,
      data: {
        type: COLUMN_DRAG_TYPE,
        statusId: status.id,
      },
      // Without another column a card is only dropped on cards: a drop in a
      // gap of the grid goes to the nearest one
      disabled: layout === 'board',
    })

    return (
      <>
        <SortableContext items={cardIds} strategy={SORTING_STRATEGY[layout]}>
          <div
            ref={setNodeRef}
            data-testid="column-cards"
            className={`${CARD_LIST_CLASS[layout]} transition-colors duration-200 ${isOver ? 'bg-foreground/5 ring-primary/20 ring-2' : ''} `}
          >
            <AnimatePresence>
              {cards.map((card) => {
                const cardProps = {
                  card,
                  commentData: comments?.[card.id],
                  showComment: cardDisplaySettings?.showComment,
                  showDescription: cardDisplaySettings?.showGitHubDescription,
                  commentText: cardDisplaySettings?.commentText,
                  onMoveToBoard,
                  onNote,
                  onRefresh,
                  onRemove,
                  onCommentChange,
                  onCommentColorChange,
                  onCommentDelete,
                  onCommentVisibilityChange,
                  v1Plan: v1Plans?.[card.id],
                  isV1PlanPending: pendingV1PlanCardIds?.has(card.id),
                  onV1PlanAction,
                  onEditV1Plan,
                  titleUrl: findTitleUrl({
                    repoOwner: card.repoOwner,
                    repoName: card.repoName,
                    meta: card.meta,
                    websiteLinks: websiteLinks?.[card.id],
                  }),
                  onSetWebsite,
                }
                // No enter animation here: it reads reduced motion, which the
                // server and the browser can disagree on
                if (resting) {
                  return (
                    <div key={card.id}>
                      <RestingRepoCard {...cardProps} />
                    </div>
                  )
                }
                return (
                  <m.div
                    key={card.id}
                    initial={
                      prefersReducedMotion ? false : { opacity: 0, y: 20 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: -20 }
                    }
                    transition={{
                      duration: prefersReducedMotion ? 0 : 0.2,
                    }}
                  >
                    <RepoCard {...cardProps} />
                  </m.div>
                )
              })}
            </AnimatePresence>

            {/* Empty column guidance */}
            {cards.length === 0 && (
              <div className="col-span-full flex flex-col items-center gap-2 py-8 text-center">
                <Inbox className="text-muted-foreground/40 h-8 w-8" />
                <p className="text-muted-foreground text-xs">
                  {layout === 'column'
                    ? 'Drop a card here, or press Add Repositories'
                    : 'No repositories yet. Press Add Repositories'}
                </p>
              </div>
            )}
          </div>
        </SortableContext>

        {/* The button of the board's header, for this column. Under the message
            when the whole board is empty */}
        {onAddCard && (
          <Button
            variant="ghost"
            size="sm"
            onClick={(event): void => {
              onAddCard(status.id, event.currentTarget)
            }}
            className={`text-muted-foreground hover:text-foreground hover:bg-foreground/10 mt-3 ${layout === 'column' ? 'w-full justify-start' : ''} ${layout === 'board' && cards.length === 0 ? 'mx-auto flex' : ''}`}
            data-testid="add-repo-button"
            // The visible words first: what is read out is what can be spoken
            aria-label={
              layout === 'column'
                ? `Add Repositories to ${status.title}`
                : 'Add Repositories to this board'
            }
            // Read by card-focus-target.ts: takes the focus when the column empties
            data-column-add-repo
          >
            <Plus className="h-4 w-4" />
            Add Repositories
          </Button>
        )}
      </>
    )
  },
)

ColumnCards.displayName = 'ColumnCards'
