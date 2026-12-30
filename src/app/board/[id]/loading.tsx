import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

/**
 * Card skeleton component for loading state.
 * Matches RepoCard dimensions with title and stats.
 */
const CardSkeleton = memo(function CardSkeleton() {
  return (
    <div className="bg-card rounded-lg border p-3">
      <div className="flex items-start gap-3">
        <Skeleton className="size-8 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-2 flex gap-3">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-12" />
      </div>
    </div>
  )
})

/**
 * Column skeleton component for loading state.
 * Shows header with title area and variable number of card skeletons.
 * @param cardCount - Number of card skeletons to display
 */
const ColumnSkeleton = memo(function ColumnSkeleton({
  cardCount,
}: {
  cardCount: number
}) {
  return (
    <div
      data-testid="column-skeleton"
      className="bg-column flex flex-col rounded-xl p-4"
    >
      {/* Column header */}
      <div className="mb-3 flex items-center justify-between">
        {/* Not the fill of a skeleton: in a light theme the column has it */}
        <Skeleton className="bg-foreground/10 h-5 w-24" />
        <Skeleton className="bg-foreground/10 size-6 rounded" />
      </div>
      {/* Cards */}
      <div className="space-y-2">
        {Array.from({ length: cardCount }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  )
})

/**
 * Skeleton of a board, with the heights of its header and the frame of its
 * columns ({@link BoardPageClient}, {@link KanbanBoard}): the first column
 * stays where it is when the board arrives.
 */
const Loading = memo(function Loading() {
  // Varying card counts for visual variety
  const columnCardCounts = [3, 2, 1, 0]

  return (
    <div className="flex h-full flex-col">
      <div className="border-border border-b px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* The title and the subtitle. Below 640px the buttons go under them */}
          <div className="flex flex-1 basis-64 flex-col gap-1 max-sm:basis-full">
            <Skeleton className="h-7 w-40 sm:h-8" />
            <Skeleton className="h-5 w-56 max-w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-36 pointer-coarse:h-11" />
            <Skeleton className="h-8 w-28 pointer-coarse:h-11" />
            <Skeleton className="size-8 max-sm:hidden pointer-coarse:size-11" />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-x-auto">
        <div className="compact:py-4 w-fit min-w-full px-4 py-6 sm:px-6">
          <div
            className="compact:gap-3 grid w-fit min-w-full gap-4"
            style={{
              gridTemplateColumns: `repeat(${columnCardCounts.length}, minmax(280px, var(--column-width)))`,
            }}
          >
            {columnCardCounts.map((count) => (
              <ColumnSkeleton key={count} cardCount={count} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
})

export default Loading
