'use client'

import { DndContext } from '@dnd-kit/core'
import { restrictToWindowEdges } from '@dnd-kit/modifiers'
import { LazyMotion, domAnimation } from 'framer-motion'
import { Plus } from 'lucide-react'
import { memo, useCallback, useMemo, useState } from 'react'

import { CardGrid } from '@/components/Board/CardGrid'
import { KanbanSkeleton } from '@/components/Board/KanbanSkeleton'
import { SetWebsiteDialog } from '@/components/Modals/SetWebsiteDialog'
import { V1PlanDialog } from '@/components/Modals/V1PlanDialog'
import { Button } from '@/components/ui/button'
import { useCommentState } from '@/hooks/board/useCommentState'
import {
  cardGridCollisionDetection,
  forgivingCollisionDetection,
  useKanbanDnD,
} from '@/hooks/board/useKanbanDnD'
import { useKanbanUndo } from '@/hooks/board/useKanbanUndo'
import { useV1PlanState } from '@/hooks/board/useV1PlanState'
import { useWebsiteLinks } from '@/hooks/board/useWebsiteLinks'
import { useMounted } from '@/hooks/use-mounted'
import type { CommentData } from '@/lib/actions/project-info'
import type {
  StatusListDomain,
  RepoCardForRedux,
  V1Plan,
} from '@/lib/models/domain'
import {
  selectStatusLists,
  selectRepoCards,
} from '@/lib/redux/slices/boardSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import type { CardDisplaySettings } from '@/lib/types/board-settings'
import type { RepoCardId, StatusListId } from '@/lib/types/brands'
import {
  boardContentForRender,
  selectHydratedBoardIdIfPresent,
} from '@/lib/utils/board-content-for-render'
import { ignoreClickAfterLift } from '@/lib/utils/ignore-click-after-lift'
import { measureDraggable } from '@/lib/utils/measure-draggable'

import { readStoredHomepage } from './find-title-url'
import { KanbanDragChrome } from './KanbanDragChrome'
import { RestingColumn, SortableColumn } from './SortableColumn'

/**
 * The comments of a board rendered without any. One object for every render:
 * {@link useCommentState} adopts a new `initialComments` object during render,
 * so a fresh `{}` each time would never settle.
 */
const NO_COMMENTS: Record<string, CommentData> = {}

/** The v1 plans of a board rendered without any, one object as above. */
const NO_V1_PLANS: Record<string, V1Plan | null> = {}

/** The saved websites of a board rendered without any, one object as above. */
const NO_WEBSITE_LINKS: Record<string, string[]> = {}

/** The saved websites of a card without any. */
const NO_WEBSITES: string[] = []

/**
 * The element around the board. Columns make it as wide as they need, and the
 * board scrolls sideways; cards alone share the width there is. On a phone
 * they begin 16px beside the rail, as the title does.
 */
const BOARD_FRAME_CLASS = {
  columns: 'compact:py-4 relative w-fit min-w-full px-4 py-6 sm:px-6',
  cards: 'compact:py-4 relative px-4 py-6 sm:px-6',
} as const

/** One object for every render: dnd-kit measures again when it changes. */
const DRAG_MEASURING = { draggable: { measure: measureDraggable } }

interface KanbanBoardProps {
  boardId?: string
  /**
   * Comments fetched by the Server Component, plus those that repositories
   * added again brought back (issue #216). Keep the object stable between
   * renders unless it changed.
   */
  initialComments?: Record<string, CommentData>
  /**
   * Comments of a refetch that was applied. The same object until the next
   * applied fetch. Absent until then.
   */
  fetchedComments?: Record<string, CommentData> | null
  /**
   * V1 plans fetched by the Server Component, plus those of repositories
   * added again. Keep the object stable, as {@link initialComments}.
   */
  initialV1Plans?: Record<string, V1Plan | null>
  /** V1 plans of a refetch that was applied, as {@link fetchedComments}. */
  fetchedV1Plans?: Record<string, V1Plan | null> | null
  /**
   * Saved websites fetched by the Server Component, plus those of
   * repositories added again. Keep the object stable, as
   * {@link initialComments}.
   */
  initialWebsiteLinks?: Record<string, string[]>
  /** Saved websites of a refetch that was applied, as {@link fetchedComments}. */
  fetchedWebsiteLinks?: Record<string, string[]> | null
  /**
   * Columns fetched by the Server Component. Shown until the store holds
   * this board, including on the server and the first client render.
   */
  initialStatusLists?: StatusListDomain[]
  /**
   * Cards fetched by the Server Component. Shown with
   * {@link initialStatusLists} until the store holds this board.
   */
  initialRepoCards?: RepoCardForRedux[]
  /** Card display settings from board.settings JSON */
  cardDisplaySettings?: CardDisplaySettings
  /** Callback when card is moved to another board */
  onMoveToAnotherBoard?: (cardId: RepoCardId) => void
  /** Callback when Note button is clicked (opens unified NoteModal with notes + links) */
  onNote?: (cardId: RepoCardId) => void
  /** Read one card's repository from GitHub and rewrite its snapshot. */
  onRefresh?: (cardId: RepoCardId) => void
  /** Callback when repository is removed from board */
  onRemove?: (cardId: RepoCardId) => void
  onEditStatus?: (status: StatusListDomain) => void
  onDeleteStatus?: (statusId: StatusListId) => void
  onAddCard?: (statusId: StatusListId, opener?: HTMLElement) => void
  /** Opens the dialog that makes a column, for a board without any */
  onAddColumn?: () => void
}

/**
 * The board of the page: its columns side by side, or its cards alone when it
 * has one column ({@link CardGrid}, issue #214).
 *
 * Rendered by {@link BoardPageClient}. The number of columns decides, so a
 * second column brings the columns back, and a drag, an undo and a save are
 * the same for both.
 */
export const KanbanBoard = memo<KanbanBoardProps>(
  ({
    boardId: _boardId = 'default-board',
    initialComments,
    fetchedComments = null,
    initialV1Plans,
    fetchedV1Plans = null,
    initialWebsiteLinks,
    fetchedWebsiteLinks = null,
    initialStatusLists,
    initialRepoCards,
    cardDisplaySettings,
    onMoveToAnotherBoard,
    onNote,
    onRefresh,
    onRemove,
    onEditStatus,
    onDeleteStatus,
    onAddCard,
    onAddColumn,
  }) => {
    // Note: _boardId is no longer used for data fetching (Phase 4 refactoring)
    // Data is now fetched by Server Component and passed via props/Redux
    // Kept for backwards compatibility and potential future use (e.g., refresh)
    // Redux state (auto-synced to LocalStorage)
    const dispatch = useAppDispatch()
    const storeStatuses = useAppSelector(selectStatusLists)
    const storeCards = useAppSelector(selectRepoCards)
    const hydratedBoardId = useAppSelector(selectHydratedBoardIdIfPresent)
    // The store is empty on the server and on the first client render
    const { columns: statuses, cards } = boardContentForRender({
      boardId: _boardId,
      hydratedBoardId,
      storeColumns: storeStatuses,
      storeCards,
      pageColumns: initialStatusLists,
      pageCards: initialRepoCards,
    })

    // Hydration-safe mounting state: prevents SSR/CSR mismatch for dynamic grid styles
    const isMounted = useMounted()

    // Memoize cards grouped by status to avoid re-creating arrays on every render.
    // Without this, each SortableColumn receives a new array ref, defeating memo().
    const EMPTY_CARDS: RepoCardForRedux[] = useMemo(() => [], [])
    const cardsByStatus = useMemo(() => {
      const grouped: Record<string, RepoCardForRedux[]> = {}
      for (const card of cards) {
        ;(grouped[card.statusId] ??= []).push(card)
      }
      return grouped
    }, [cards])

    // Comment state: optimistic updates + DB persistence
    const {
      comments,
      handleCommentChange,
      handleCommentColorChange,
      handleCommentDelete,
      handleCommentVisibilityChange,
    } = useCommentState({
      initialComments: initialComments ?? NO_COMMENTS,
      fetchedComments,
    })

    // V1 plans: what the owner writes, and what is approved, ticked, closed
    // and cleared on a card
    const {
      v1Plans,
      pendingV1PlanCardIds,
      handleV1PlanAction,
      saveV1PlanEdit,
    } = useV1PlanState({
      initialV1Plans: initialV1Plans ?? NO_V1_PLANS,
      fetchedV1Plans,
    })

    // Saved websites: the title of a card opens the first one
    const { websiteLinks, saveWebsite } = useWebsiteLinks({
      initialWebsiteLinks: initialWebsiteLinks ?? NO_WEBSITE_LINKS,
      fetchedWebsiteLinks,
    })

    // Card whose website is being set in the dialog, `null` while closed
    const [websiteDialogCardId, setWebsiteDialogCardId] =
      useState<RepoCardId | null>(null)
    const openWebsiteDialog = useCallback((cardId: RepoCardId) => {
      setWebsiteDialogCardId(cardId)
    }, [])
    const closeWebsiteDialog = useCallback(() => {
      setWebsiteDialogCardId(null)
    }, [])
    // Gone when a fetch took the card off this board while the dialog was open
    const websiteDialogCard = cards.find(
      (card) => card.id === websiteDialogCardId,
    )

    // Card whose v1 plan is being written in the dialog, `null` while closed
    const [v1PlanDialogCardId, setV1PlanDialogCardId] =
      useState<RepoCardId | null>(null)
    const openV1PlanDialog = useCallback((cardId: RepoCardId) => {
      setV1PlanDialogCardId(cardId)
    }, [])
    const closeV1PlanDialog = useCallback(() => {
      setV1PlanDialogCardId(null)
    }, [])
    // Gone when a fetch took the card off this board while the dialog was open
    const v1PlanDialogCard = cards.find(
      (card) => card.id === v1PlanDialogCardId,
    )

    // Undo hook: history stacks + Z-key shortcut (self-contained)
    const { pushCardHistory, pushColumnHistory } = useKanbanUndo({
      dispatch,
      cards,
      statuses,
    })

    // DnD hook: sensors, handlers, grid calculations
    const {
      sensors,
      columnIds,
      handleDragEnd,
      gridDimensions,
      sortedStatuses,
    } = useKanbanDnD({
      statuses,
      cards,
      cardsByStatus,
      EMPTY_CARDS,
      dispatch,
      pushCardHistory,
      pushColumnHistory,
    })

    if (statuses.length === 0) {
      return (
        <LazyMotion features={domAnimation}>
          <div className="w-full px-4 py-6 sm:px-6">
            {/* The store holds this board, so nothing more is coming: a
                skeleton would stay for good (issue #169) */}
            {hydratedBoardId === _boardId ? (
              <NoColumnsMessage onAddColumn={onAddColumn} />
            ) : (
              <KanbanSkeleton />
            )}
          </div>
        </LazyMotion>
      )
    }

    const isCardGrid = sortedStatuses.length === 1
    const columns = sortedStatuses.map((status) => {
      const cardsProps = {
        status,
        cards: cardsByStatus[status.id] ?? EMPTY_CARDS,
        comments,
        cardDisplaySettings,
        onMoveToBoard: onMoveToAnotherBoard,
        onNote,
        onRefresh,
        onRemove,
        onCommentChange: handleCommentChange,
        onCommentColorChange: handleCommentColorChange,
        onCommentDelete: handleCommentDelete,
        onCommentVisibilityChange: handleCommentVisibilityChange,
        v1Plans,
        pendingV1PlanCardIds,
        onV1PlanAction: handleV1PlanAction,
        onEditV1Plan: openV1PlanDialog,
        websiteLinks,
        onSetWebsite: openWebsiteDialog,
        onAddCard,
      }
      if (isCardGrid) {
        return <CardGrid key={status.id} {...cardsProps} resting={!isMounted} />
      }
      const columnProps = {
        ...cardsProps,
        onEditStatus,
        onDeleteStatus,
        gridStyle: {
          gridRow: status.gridRow + 1, // CSS grid is 1-indexed
          gridColumn: status.gridCol + 1,
        },
      }
      // No drag ids until mount: they would not match the browser
      return isMounted ? (
        <SortableColumn key={status.id} {...columnProps} />
      ) : (
        <RestingColumn key={status.id} {...columnProps} />
      )
    })

    // The server and the first client render stop here. The columns' drag
    // ids would not match. The context below is named kanban-board, so its
    // description does not follow dnd-kit's counter.
    if (!isMounted) {
      return (
        <LazyMotion features={domAnimation}>
          <div
            className={BOARD_FRAME_CLASS[isCardGrid ? 'cards' : 'columns']}
            data-testid="board-frame"
          >
            {isCardGrid ? (
              columns
            ) : (
              <div
                className="compact:gap-3 grid w-fit min-w-full gap-4 pb-4"
                suppressHydrationWarning
                style={{
                  gridTemplateColumns:
                    'repeat(1, minmax(280px, var(--column-width)))',
                  gridTemplateRows: 'repeat(1, auto)',
                }}
              >
                {columns}
              </div>
            )}
          </div>
        </LazyMotion>
      )
    }

    return (
      <LazyMotion features={domAnimation}>
        <div
          className={BOARD_FRAME_CLASS[isCardGrid ? 'cards' : 'columns']}
          data-testid="board-frame"
        >
          <DndContext
            id="kanban-board"
            sensors={sensors}
            collisionDetection={
              isCardGrid
                ? cardGridCollisionDetection
                : forgivingCollisionDetection
            }
            measuring={DRAG_MEASURING}
            // The title of a card is a link, and a card is dragged by it
            onDragStart={ignoreClickAfterLift}
            onDragEnd={handleDragEnd}
            modifiers={[restrictToWindowEdges]}
          >
            <KanbanDragChrome
              columnIds={columnIds}
              statuses={sortedStatuses}
              gridDimensions={gridDimensions}
              cardsByStatus={cardsByStatus}
              emptyCards={EMPTY_CARDS}
              cards={cards}
              isCardGrid={isCardGrid}
            >
              {columns}
            </KanbanDragChrome>
          </DndContext>
          {/* Outside the DndContext: no press or key of the dialog reaches a
              card. Mounted per opening */}
          {v1PlanDialogCardId && (
            <V1PlanDialog
              key={v1PlanDialogCardId}
              cardId={v1PlanDialogCardId}
              repository={v1PlanDialogCard?.title ?? ''}
              isCardOnBoard={v1PlanDialogCard !== undefined}
              plan={v1Plans[v1PlanDialogCardId] ?? null}
              isPending={pendingV1PlanCardIds.has(v1PlanDialogCardId)}
              onSave={async (edit) => saveV1PlanEdit(v1PlanDialogCardId, edit)}
              onClose={closeV1PlanDialog}
            />
          )}
          {websiteDialogCardId && (
            <SetWebsiteDialog
              key={websiteDialogCardId}
              cardId={websiteDialogCardId}
              repository={websiteDialogCard?.title ?? ''}
              isCardOnBoard={websiteDialogCard !== undefined}
              websites={websiteLinks[websiteDialogCardId] ?? NO_WEBSITES}
              homepage={readStoredHomepage(websiteDialogCard?.meta)}
              onSave={async (shownWebsites, website) =>
                saveWebsite(websiteDialogCardId, shownWebsites, website)
              }
              onClose={closeWebsiteDialog}
            />
          )}
        </div>
      </LazyMotion>
    )
  },
)
KanbanBoard.displayName = 'KanbanBoard'

/**
 * What a board without any column says. {@link KanbanBoard} renders it when
 * the store holds the board. The server gives such a board new columns when
 * it is opened and keeps the last one from being deleted, so this is for a
 * board whose columns went away under an open page.
 */
const NoColumnsMessage = memo(function NoColumnsMessage({
  onAddColumn,
}: Pick<KanbanBoardProps, 'onAddColumn'>) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <p className="text-muted-foreground text-sm">
        This board has no columns. Its cards need one to stand in.
      </p>
      {onAddColumn && (
        <Button variant="outline" size="sm" onClick={onAddColumn}>
          <Plus className="h-4 w-4" />
          Add Column
        </Button>
      )}
    </div>
  )
})
