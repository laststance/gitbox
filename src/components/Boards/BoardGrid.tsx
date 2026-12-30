/**
 * Board Grid Component
 *
 * A grid of board cards with optimistic UI updates for rename/delete/reorder operations.
 * Supports drag & drop reordering via @dnd-kit when enableDnD is true.
 */

'use client'

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import { restrictToWindowEdges } from '@dnd-kit/modifiers'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import {
  memo,
  useCallback,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'
import { match } from 'ts-pattern'

import { useMockPage } from '@/components/Onboarding/mock-page-context'
import { Button } from '@/components/ui/button'
import { updateBoardPositions } from '@/lib/actions/board'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import type { Tables } from '@/lib/supabase/types'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { reloadPage } from '@/lib/utils/reload-page'

import { BoardCard } from './BoardCard'
import { restoreBoardOrder } from './restore-board-order'
import { SortableBoardCard } from './SortableBoardCard'
import type { BoardSummary } from './summarize-boards'

type Board = Tables<'board'>

const updateBoardById = (boards: Board[], id: string, patch: Partial<Board>) =>
  boards.map((b) => (b.id === id ? { ...b, ...patch } : b))

/**
 * Action types for optimistic updates
 */
type OptimisticAction =
  | { type: 'rename'; boardId: string; newName: string }
  | { type: 'delete'; boardId: string }
  | { type: 'toggleFavorite'; boardId: string; isFavorite: boolean }
  | { type: 'reorder'; boards: Board[] }

interface BoardGridProps {
  /** Initial boards data from server */
  initialBoards: Board[]
  /** Enable drag & drop reordering (default: true, disabled on favorites page) */
  enableDnD?: boolean
  /** What is on each board, by board id. A board without one shows its age */
  summaries?: Record<string, BoardSummary>
}

/** Stands in when the page sent no summaries. */
const NO_SUMMARIES: Record<string, BoardSummary> = {}

/**
 * Board Grid with optimistic updates and DnD reordering
 *
 * Displays a grid of board cards and handles optimistic UI updates
 * for rename, delete, favorite, and reorder operations.
 *
 * @example
 * // In Server Component with DnD (default)
 * <BoardGrid initialBoards={boards} />
 *
 * // Without DnD (e.g., favorites page)
 * <BoardGrid initialBoards={boards} enableDnD={false} />
 */
export const BoardGrid = memo(function BoardGrid({
  initialBoards,
  enableDnD = true,
  summaries = NO_SUMMARIES,
}: BoardGridProps) {
  // Local state persists board mutations (reorder, delete, rename, favorite)
  // across renders. useOptimistic alone reverts when no transition is pending
  // and this project doesn't use revalidatePath for Supabase operations.
  const [localBoards, setLocalBoards] = useState(initialBoards)
  const mockPage = useMockPage()
  /** The last drag. An earlier one whose save fails puts nothing back. */
  const lastReorderRef = useRef<symbol>(null)
  /** The order the server has, as far as this page knows. */
  const storedOrderRef = useRef(initialBoards)

  const [optimisticBoards, updateOptimisticBoards] = useOptimistic(
    localBoards,
    (state: Board[], action: OptimisticAction): Board[] =>
      match(action)
        .with({ type: 'rename' }, ({ boardId, newName }) =>
          updateBoardById(state, boardId, { name: newName }),
        )
        .with({ type: 'delete' }, ({ boardId }) =>
          state.filter((b) => b.id !== boardId),
        )
        .with({ type: 'toggleFavorite' }, ({ boardId, isFavorite }) =>
          updateBoardById(state, boardId, { is_favorite: isFavorite }),
        )
        .with({ type: 'reorder' }, ({ boards }) => boards)
        .exhaustive(),
  )

  // DnD state: track which board is currently being dragged
  const [activeBoard, setActiveBoard] = useState<Board | null>(null)

  // Memoize board IDs for SortableContext
  const boardIds = useMemo(
    () => optimisticBoards.map((b) => b.id),
    [optimisticBoards],
  )

  // DnD sensors: same config as KanbanBoard
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const handleRename = useCallback(
    (boardId: string, newName: string) => {
      updateOptimisticBoards({ type: 'rename', boardId, newName })
      setLocalBoards((prev) =>
        updateBoardById(prev, boardId, { name: newName }),
      )
    },
    [updateOptimisticBoards],
  )

  const handleDelete = useCallback(
    (boardId: string) => {
      updateOptimisticBoards({ type: 'delete', boardId })
      setLocalBoards((prev) => prev.filter((b) => b.id !== boardId))
    },
    [updateOptimisticBoards],
  )

  const handleToggleFavorite = useCallback(
    (boardId: string, isFavorite: boolean) => {
      updateOptimisticBoards({ type: 'toggleFavorite', boardId, isFavorite })
      setLocalBoards((prev) =>
        updateBoardById(prev, boardId, { is_favorite: isFavorite }),
      )
    },
    [updateOptimisticBoards],
  )

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const board = optimisticBoards.find((b) => b.id === event.active.id)
      setActiveBoard(board ?? null)
    },
    [optimisticBoards],
  )

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveBoard(null)

      const { active, over } = event
      if (!over || active.id === over.id) return

      const oldIndex = localBoards.findIndex((b) => b.id === active.id)
      const newIndex = localBoards.findIndex((b) => b.id === over.id)
      if (oldIndex === -1 || newIndex === -1) return

      // Compute new order
      const reordered = arrayMove(localBoards, oldIndex, newIndex)

      // Assign sequential positions
      const reorderedWithPositions = reordered.map((board, index) => ({
        ...board,
        position: index,
      }))

      // Persist in local state (persists across renders unlike useOptimistic)
      setLocalBoards(reorderedWithPositions)
      const reorder = Symbol('reorder')
      lastReorderRef.current = reorder

      // Sync to Supabase
      try {
        const result = await (
          mockPage?.updateBoardPositions ?? updateBoardPositions
        )(
          reorderedWithPositions.map((b) => ({
            id: b.id,
            position: b.position,
          })),
        )
        if (result.success) {
          storedOrderRef.current = reorderedWithPositions
          return
        }
        toast.error('Failed to update board order')
      } catch {
        // The request broke off, and the order may be stored all the same
        toast.error('Could not confirm the order of your boards', {
          description: 'Check your connection and reload the page.',
          duration: TOAST_WITH_ACTION_DURATION_MS,
          action: { label: 'Reload page', onClick: reloadPage },
        })
      }
      // A later reorder has sent the order of all boards
      if (lastReorderRef.current !== reorder) return
      setLocalBoards((current) =>
        restoreBoardOrder(storedOrderRef.current, current),
      )
    },
    [localBoards, mockPage],
  )

  const handleDragCancel = useCallback(() => {
    setActiveBoard(null)
  }, [])

  if (optimisticBoards.length === 0) {
    return <EmptyState />
  }

  // Without DnD (favorites page) — render plain grid
  if (!enableDnD) {
    return (
      <div className="compact:gap-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {optimisticBoards.map((board) => (
          <BoardCard
            key={board.id}
            board={board}
            summary={summaries[board.id]}
            onRename={handleRename}
            onDelete={handleDelete}
            onToggleFavorite={handleToggleFavorite}
          />
        ))}
      </div>
    )
  }

  // With DnD — wrap in DndContext + SortableContext
  return (
    <DndContext
      // The description element. Without an id, dnd-kit counts
      // DndDescribedBy-0 on the server and DndDescribedBy-1 in the browser
      // when another context rendered first, and the drag handle points
      // at an element that is not there.
      id="board-list"
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToWindowEdges]}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext items={boardIds} strategy={rectSortingStrategy}>
        <div className="compact:gap-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {optimisticBoards.map((board) => (
            <SortableBoardCard
              key={board.id}
              board={board}
              summary={summaries[board.id]}
              onRename={handleRename}
              onDelete={handleDelete}
              onToggleFavorite={handleToggleFavorite}
            />
          ))}
        </div>
      </SortableContext>

      {/* Drag overlay: static clone of the dragged board card */}
      <DragOverlay>
        {activeBoard ? (
          <div className="scale-105 rotate-2 opacity-90 shadow-2xl">
            <BoardCard
              board={activeBoard}
              summary={summaries[activeBoard.id]}
              onRename={handleRename}
              onDelete={handleDelete}
              onToggleFavorite={handleToggleFavorite}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}, areServerRenderedPropsEqual)

// ========================================
// Empty State Component
// ========================================

/**
 * Empty state displayed when there are no boards.
 */
const EmptyState = memo(function EmptyState() {
  return (
    <div className="border-border bg-muted flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-12 text-center">
      <svg
        className="text-muted-foreground h-12 w-12"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"
        />
      </svg>
      <h2 className="text-foreground mt-4 text-xl font-semibold">
        No boards yet
      </h2>
      <p className="text-muted-foreground mt-2 text-sm">
        Get started by creating your first board
      </p>
      <Button asChild className="mt-6">
        <Link href="/boards/new" className="gap-2">
          <Plus className="h-5 w-5" />
          Create Board
        </Link>
      </Button>
    </div>
  )
})
