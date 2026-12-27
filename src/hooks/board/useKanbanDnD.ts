/**
 * useKanbanDnD Hook
 *
 * Extracts all drag-and-drop logic from KanbanBoard:
 * - Sensor configuration (Mouse, Touch, Keyboard)
 * - Custom collision detection (forgivingCollisionDetection)
 * - Drag end handler with column sub-handlers
 * - Grid dimension calculations
 *
 * What is being dragged is read from dnd-kit by {@link KanbanDragChrome},
 * inside the context. This hook runs outside that context, so it does not
 * keep a copy.
 *
 * @example
 * const dnd = useKanbanDnD({ statuses, cards, cardsByStatus, EMPTY_CARDS, dispatch, pushCardHistory, pushColumnHistory })
 * <DndContext sensors={dnd.sensors} collisionDetection={forgivingCollisionDetection}
 *   onDragEnd={dnd.handleDragEnd}>
 *   <SortableContext items={dnd.columnIds}>...</SortableContext>
 * </DndContext>
 */

import type {
  CollisionDetection,
  DragEndEvent,
  DroppableContainer,
} from '@dnd-kit/core'
import {
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import * as Sentry from '@sentry/nextjs'
import { useCallback, useMemo } from 'react'

import { COLUMN_INSERT_DROP_TYPE } from '@/components/Board/ColumnInsertZone'
import { NEW_ROW_DROP_TYPE } from '@/components/Board/NewRowDropZone'
import { COLUMN_DRAG_TYPE } from '@/components/Board/SortableColumn'
import {
  updateRepoCardPosition,
  batchUpdateRepoCardOrders,
  swapStatusListPositions,
  batchUpdateStatusListPositions,
  updateStatusListPosition,
} from '@/lib/actions/board'
import type { StatusListDomain, RepoCardForRedux } from '@/lib/models/domain'
import { setStatusLists, setRepoCards } from '@/lib/redux/slices/boardSlice'
import {
  rollbackRepoCards,
  rollbackStatusLists,
  trackBoardWrite,
} from '@/lib/redux/slices/boardSyncSlice'
import type { AppDispatch } from '@/lib/redux/store'
import type { StatusListId } from '@/lib/types/brands'
import { reportThrownBoardSave } from '@/lib/utils/notify-failed-board-save'
import {
  OwnElementKeyboardSensor,
  OwnElementMouseSensor,
  OwnElementTouchSensor,
} from '@/lib/utils/own-element-sensors'
import { reportUnconfirmedBoardSave } from '@/lib/utils/report-unconfirmed-board-save'
import { rollbackIfPositionWriteFailed } from '@/lib/utils/rollback-if-position-write-failed'

/**
 * Custom collision detection algorithm for more forgiving column swap.
 *
 * Combines `pointerWithin` (priority) with `closestCenter` (fallback):
 * - pointerWithin: Triggers when pointer is INSIDE a droppable (very forgiving)
 * - closestCenter: Falls back to center-distance calculation when pointer is outside all droppables
 *
 * A dragged column only meets what a column can be dropped on. The cards of a
 * column, and the list that holds them, lie inside it and under its name,
 * which stays at the top while the board scrolls: one of them was found
 * first, and a column dropped there went nowhere.
 *
 * @param args - Collision detection arguments from @dnd-kit
 * @returns Array of collision results, prioritizing pointer-based collisions
 */
export const forgivingCollisionDetection: CollisionDetection = (args) => {
  const targets =
    args.active.data.current?.type === COLUMN_DRAG_TYPE
      ? {
          ...args,
          droppableContainers:
            args.droppableContainers.filter(isColumnDropTarget),
        }
      : args
  const pointerCollisions = pointerWithin(targets)
  if (pointerCollisions.length > 0) {
    return pointerCollisions
  }
  return closestCenter(targets)
}

/**
 * Where a card is dropped on a board that shows its cards alone.
 *
 * Between two cards and under a short one there is nothing to drop on, and a
 * grid has much of both, so the nearest card counts. `closestCenter` compares
 * the middle of the cards with the middle of the copy that is dragged, which
 * holds the title only: a card held at its edge stayed where it was, and a
 * tall one picked up with the keyboard was over its neighbor before it moved.
 * A pointer is measured to the edge of a card, and a keyboard drag, which has
 * no pointer, from corner to corner. Passed to the `DndContext` by
 * {@link KanbanBoard}.
 *
 * @param args - Collision detection arguments from @dnd-kit
 * @returns The cards, the nearest one first.
 */
export const cardGridCollisionDetection: CollisionDetection = ({
  pointerCoordinates,
  collisionRect,
  droppableContainers,
  droppableRects,
}) => {
  const collisions = droppableContainers.flatMap((droppableContainer) => {
    const { id } = droppableContainer
    const rect = droppableRects.get(id)
    if (!rect) return []
    if (pointerCoordinates === null) {
      const value = Math.hypot(
        rect.left - collisionRect.left,
        rect.top - collisionRect.top,
      )
      return [{ id, data: { droppableContainer, value } }]
    }
    const { x, y } = pointerCoordinates
    // 0 on an axis on which the pointer lies within the card
    const gapX = Math.max(rect.left - x, 0, x - rect.right)
    const gapY = Math.max(rect.top - y, 0, y - rect.bottom)
    return [{ id, data: { droppableContainer, value: Math.hypot(gapX, gapY) } }]
  })
  return collisions.sort((near, far) => near.data.value - far.data.value)
}

/**
 * Whether a column can be dropped on this: another column, a free cell or a
 * new row. The list of cards in a column has the type of a column too, for
 * the cards that are dropped on it, but no `status`.
 */
function isColumnDropTarget({ data }: DroppableContainer): boolean {
  const type: unknown = data.current?.type
  return (
    type === NEW_ROW_DROP_TYPE ||
    type === COLUMN_INSERT_DROP_TYPE ||
    (type === COLUMN_DRAG_TYPE && data.current?.status !== undefined)
  )
}

/** First line of the toast shown when a card drag was not saved. */
const CARD_MOVE_FAILED_TOAST_TITLE = 'Failed to move card'

/** First line of the toast shown when a column drag was not saved. */
const COLUMN_MOVE_FAILED_TOAST_TITLE = 'Failed to move column'

interface UseKanbanDnDParams {
  /** Status lists (columns) from Redux */
  statuses: StatusListDomain[]
  /** All repo cards from Redux */
  cards: RepoCardForRedux[]
  /** Cards grouped by statusId for efficient lookup */
  cardsByStatus: Record<string, RepoCardForRedux[]>
  /** Stable empty array reference for fallback */
  EMPTY_CARDS: RepoCardForRedux[]
  /** Redux dispatch function */
  dispatch: AppDispatch
  /** Push a card snapshot to the undo history stack */
  pushCardHistory: (snapshot: RepoCardForRedux[]) => void
  /** Push a column snapshot to the undo history stack */
  pushColumnHistory: (snapshot: StatusListDomain[]) => void
}

interface UseKanbanDnDReturn {
  /** Configured sensors for Mouse, Touch, and Keyboard */
  sensors: ReturnType<typeof useSensors>
  /** Sorted column IDs for SortableContext */
  columnIds: string[]
  /** Handle drag end — dispatches to column/card sub-handlers */
  handleDragEnd: (event: DragEndEvent) => Promise<void>
  /** Grid dimensions for CSS grid template */
  gridDimensions: { maxRow: number; maxCol: number }
  /** Statuses sorted by gridRow then gridCol for rendering */
  sortedStatuses: StatusListDomain[]
}

/**
 * Hook for all Kanban board drag-and-drop logic.
 *
 * @param params - Board state and dispatch
 * @returns DnD state and handlers for DndContext
 *
 * @example
 * const { sensors, handleDragEnd, columnIds } = useKanbanDnD({
 *   statuses, cards, cardsByStatus, EMPTY_CARDS, dispatch,
 *   pushCardHistory, pushColumnHistory,
 * })
 */
export function useKanbanDnD(params: UseKanbanDnDParams): UseKanbanDnDReturn {
  const {
    statuses,
    cards,
    cardsByStatus,
    EMPTY_CARDS,
    dispatch,
    pushCardHistory,
    pushColumnHistory,
  } = params

  // Sorted statuses for consistent rendering (by gridRow, then gridCol)
  const sortedStatuses = useMemo(
    () =>
      [...statuses].sort((a, b) => {
        if (a.gridRow !== b.gridRow) return a.gridRow - b.gridRow
        return a.gridCol - b.gridCol
      }),
    [statuses],
  )

  // Grid dimensions for CSS grid template
  const gridDimensions = useMemo(() => {
    if (statuses.length === 0) return { maxRow: 0, maxCol: 0 }
    const maxRow = Math.max(...statuses.map((s) => s.gridRow))
    const maxCol = Math.max(...statuses.map((s) => s.gridCol))
    return { maxRow, maxCol }
  }, [statuses])

  // Column IDs for SortableContext
  const columnIds = useMemo(
    () => sortedStatuses.map((s) => s.id),
    [sortedStatuses],
  )

  // Sensor configuration. A drag starts only from a press or a key on the
  // card or the column header itself (mayStartDrag): not from one in a menu
  // or a dialog they render, which React hands up here although it is drawn
  // elsewhere on the page, and not from one on a button, a link or a field
  // inside them or in the box of the comment editor
  const sensors = useSensors(
    useSensor(OwnElementMouseSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(OwnElementTouchSensor, {
      activationConstraint: {
        delay: 200,
        tolerance: 6,
      },
    }),
    useSensor(OwnElementKeyboardSensor),
  )

  /** Save current column state to undo history (max 10 entries) */
  const recordColumnHistory = useCallback(() => {
    pushColumnHistory(statuses)
  }, [statuses, pushColumnHistory])

  /** Handle column dropped on NewRowDropZone */
  const handleNewRowDrop = useCallback(
    async (
      activeStatus: StatusListDomain,
      targetRow: number,
      targetCol: number,
    ) => {
      recordColumnHistory()

      const updatedStatuses = statuses.map((status) =>
        status.id === activeStatus.id
          ? { ...status, gridRow: targetRow, gridCol: targetCol }
          : status,
      )
      dispatch(setStatusLists(updatedStatuses))

      try {
        await rollbackIfPositionWriteFailed(
          trackBoardWrite(
            dispatch,
            updateStatusListPosition(activeStatus.id, targetRow, targetCol),
            () => reportUnconfirmedBoardSave('moveColumnToNewRow'),
          ),
          COLUMN_MOVE_FAILED_TOAST_TITLE,
          () => dispatch(rollbackStatusLists(updatedStatuses, statuses)),
        )
      } catch (error) {
        Sentry.captureException(error, {
          tags: { action: 'moveColumnToNewRow' },
        })
        reportThrownBoardSave(
          dispatch,
          COLUMN_MOVE_FAILED_TOAST_TITLE,
          dispatch(rollbackStatusLists(updatedStatuses, statuses)),
        )
      }
    },
    [statuses, dispatch, recordColumnHistory],
  )

  /** Handle column dropped on ColumnInsertZone (empty grid position) */
  const handleColumnInsertDrop = useCallback(
    async (
      activeStatus: StatusListDomain,
      targetRow: number,
      targetCol: number,
    ) => {
      if (
        activeStatus.gridRow === targetRow &&
        activeStatus.gridCol === targetCol
      ) {
        return
      }

      recordColumnHistory()

      const updates: Array<{ id: string; gridRow: number; gridCol: number }> = [
        { id: activeStatus.id, gridRow: targetRow, gridCol: targetCol },
      ]

      const columnAtTarget = statuses.find(
        (s) =>
          s.id !== activeStatus.id &&
          s.gridRow === targetRow &&
          s.gridCol === targetCol,
      )
      if (columnAtTarget) {
        for (const col of statuses.filter(
          (s) =>
            s.id !== activeStatus.id &&
            s.gridRow === targetRow &&
            s.gridCol >= targetCol,
        )) {
          updates.push({
            id: col.id,
            gridRow: col.gridRow,
            gridCol: col.gridCol + 1,
          })
        }
      }

      const updateMap = new Map(updates.map((u) => [u.id, u]))
      const updatedStatuses = statuses.map((status) => {
        const update = updateMap.get(status.id)
        return update
          ? { ...status, gridRow: update.gridRow, gridCol: update.gridCol }
          : status
      })
      dispatch(setStatusLists(updatedStatuses))

      try {
        await rollbackIfPositionWriteFailed(
          trackBoardWrite(
            dispatch,
            batchUpdateStatusListPositions(updates),
            () => reportUnconfirmedBoardSave('insertColumn'),
          ),
          COLUMN_MOVE_FAILED_TOAST_TITLE,
          () => dispatch(rollbackStatusLists(updatedStatuses, statuses)),
        )
      } catch (error) {
        Sentry.captureException(error, { tags: { action: 'insertColumn' } })
        reportThrownBoardSave(
          dispatch,
          COLUMN_MOVE_FAILED_TOAST_TITLE,
          dispatch(rollbackStatusLists(updatedStatuses, statuses)),
        )
      }
    },
    [statuses, dispatch, recordColumnHistory],
  )

  /** Handle column swap (drop on another column) */
  const handleColumnSwap = useCallback(
    async (activeStatus: StatusListDomain, overStatus: StatusListDomain) => {
      recordColumnHistory()

      const updatedStatuses = statuses.map((status) => {
        if (status.id === activeStatus.id) {
          return {
            ...status,
            gridRow: overStatus.gridRow,
            gridCol: overStatus.gridCol,
          }
        }
        if (status.id === overStatus.id) {
          return {
            ...status,
            gridRow: activeStatus.gridRow,
            gridCol: activeStatus.gridCol,
          }
        }
        return status
      })
      dispatch(setStatusLists(updatedStatuses))

      try {
        await trackBoardWrite(
          dispatch,
          swapStatusListPositions(activeStatus.id, overStatus.id),
          () => reportUnconfirmedBoardSave('swapColumnPositions'),
        )
      } catch (error) {
        Sentry.captureException(error, {
          tags: { action: 'swapColumnPositions' },
        })
        reportThrownBoardSave(
          dispatch,
          COLUMN_MOVE_FAILED_TOAST_TITLE,
          dispatch(rollbackStatusLists(updatedStatuses, statuses)),
        )
      }
    },
    [statuses, dispatch, recordColumnHistory],
  )

  /** Handle drag end — dispatches to column/card sub-handlers */
  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event

      if (!over) return

      // Column drag operations
      if (active.data.current?.type === COLUMN_DRAG_TYPE) {
        if (active.id === over.id) return

        const activeStatus = statuses.find((s) => s.id === active.id)
        const overData = over.data.current

        if (overData?.type === NEW_ROW_DROP_TYPE && activeStatus) {
          await handleNewRowDrop(
            activeStatus,
            overData.gridRow as number,
            overData.gridCol as number,
          )
          return
        }
        if (overData?.type === COLUMN_INSERT_DROP_TYPE && activeStatus) {
          await handleColumnInsertDrop(
            activeStatus,
            overData.gridRow as number,
            overData.gridCol as number,
          )
          return
        }

        const overStatus = statuses.find((s) => s.id === over.id)
        if (activeStatus && overStatus) {
          await handleColumnSwap(activeStatus, overStatus)
        }
        return
      }

      // Card drag operations
      const activeCard = cards.find((c) => c.id === active.id)
      if (!activeCard) return

      // Resolve target column. Target statuses come from several untyped sources
      // (`over.data.current`, stringified drop IDs), so each branch validates the
      // resolved ID against the known `statuses` list before branding it.
      const overData = over.data.current
      const resolveTargetStatusId = (): StatusListId => {
        const matchStatus = (id: string): StatusListId | null => {
          const status = statuses.find((s) => s.id === id)
          return status ? status.id : null
        }

        if (
          overData?.type === 'column' &&
          typeof overData.statusId === 'string'
        ) {
          const matched = matchStatus(overData.statusId)
          if (matched) return matched
        }

        const overCard = cards.find((c) => c.id === over.id)
        if (overCard) return overCard.statusId

        const overId = over.id.toString()
        const stripped = overId.startsWith('droppable-')
          ? overId.slice('droppable-'.length)
          : overId
        return matchStatus(stripped) ?? activeCard.statusId
      }
      const targetStatusId = resolveTargetStatusId()

      if (activeCard.statusId === targetStatusId) {
        // Reorder within same column
        const columnCards = cardsByStatus[targetStatusId] ?? EMPTY_CARDS
        const oldIndex = columnCards.findIndex((c) => c.id === active.id)
        const newIndex = columnCards.findIndex((c) => c.id === over.id)

        // Dropping a card on itself changes nothing. Remembering it would
        // make the next Z say there is nothing to undo, and hide an earlier drag.
        if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
          pushCardHistory(cards)
          const reordered = arrayMove(columnCards, oldIndex, newIndex)
          const otherCards = cards.filter((c) => c.statusId !== targetStatusId)
          const reorderedCards = [...otherCards, ...reordered]
          dispatch(setRepoCards(reorderedCards))

          const updates = reordered.map((card, index) => ({
            id: card.id,
            statusId: targetStatusId,
            order: index,
          }))
          try {
            await trackBoardWrite(
              dispatch,
              batchUpdateRepoCardOrders(updates),
              () => reportUnconfirmedBoardSave('syncCardOrder'),
            )
          } catch (error) {
            Sentry.captureException(error, {
              tags: { action: 'syncCardOrder' },
            })
            reportThrownBoardSave(
              dispatch,
              CARD_MOVE_FAILED_TOAST_TITLE,
              dispatch(rollbackRepoCards(reorderedCards, cards)),
            )
          }
        }
      } else {
        // Move to different column
        pushCardHistory(cards)
        const updatedCards = cards.map((c) =>
          c.id === activeCard.id ? { ...c, statusId: targetStatusId } : c,
        )
        dispatch(setRepoCards(updatedCards))

        try {
          const targetColumnCards = updatedCards.filter(
            (c) => c.statusId === targetStatusId,
          )
          const newOrder = targetColumnCards.findIndex(
            (c) => c.id === activeCard.id,
          )
          await trackBoardWrite(
            dispatch,
            updateRepoCardPosition(activeCard.id, targetStatusId, newOrder),
            () => reportUnconfirmedBoardSave('syncCardPosition'),
          )
        } catch (error) {
          Sentry.captureException(error, {
            tags: { action: 'syncCardPosition' },
          })
          reportThrownBoardSave(
            dispatch,
            CARD_MOVE_FAILED_TOAST_TITLE,
            dispatch(rollbackRepoCards(updatedCards, cards)),
          )
        }
      }
    },
    [
      statuses,
      cards,
      cardsByStatus,
      EMPTY_CARDS,
      dispatch,
      pushCardHistory,
      handleNewRowDrop,
      handleColumnInsertDrop,
      handleColumnSwap,
    ],
  )

  return {
    sensors,
    columnIds,
    handleDragEnd,
    gridDimensions,
    sortedStatuses,
  }
}
