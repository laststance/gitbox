import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

/** Two rows of a wide window. */
const SKELETON_CARD_COUNT = 6

/**
 * Stands in for the boards of {@link BoardGrid} while they are read: the same
 * grid and the same card, with a name, the line under it and the columns.
 *
 * Rendered by the skeletons of `/boards` and `/boards/favorites`. A change to
 * the grid or to {@link BoardCard} belongs here too: `page-header.spec.ts`
 * measures that the first board stands where its skeleton stood.
 *
 * @example
 * <BoardCardSkeletons />
 */
export const BoardCardSkeletons = memo(function BoardCardSkeletons() {
  return (
    <div
      className="compact:gap-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      data-testid="board-card-skeletons"
    >
      {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
        <div
          key={index}
          className="bg-card compact:p-4 rounded-lg border p-6 shadow-sm"
        >
          <Skeleton className="h-7 w-36 max-w-full" />
          <Skeleton className="mt-1 h-5 w-52 max-w-full" />
          <Skeleton className="compact:mt-2 mt-4 h-4 w-40 max-w-full" />
        </div>
      ))}
    </div>
  )
})
