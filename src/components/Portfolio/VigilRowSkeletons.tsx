import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import {
  VIGIL_ROW_AGE_CLASS,
  VIGIL_ROW_DETAILS_CLASS,
  VIGIL_ROW_GRID_CLASS,
  VIGIL_ROW_LINE_CLASS,
} from './vigil-row-layout'

/** Rows of each lane: together they fill a window of ordinary height. */
const SKELETON_ROWS_BY_LANE = [3, 4, 4]

/**
 * Placeholders in the shape of {@link VigilLane}, without a name: which lanes
 * have rows is not known yet.
 *
 * Rendered by {@link VigilPage} while GitHub is asked, and by the
 * `loading.tsx` of the page.
 *
 * @example
 * {lanes ? <VigilLane … /> : <VigilRowSkeletons />}
 */
export const VigilRowSkeletons = memo(function VigilRowSkeletons() {
  return SKELETON_ROWS_BY_LANE.map((rowCount, laneIndex) => (
    <div key={laneIndex} aria-hidden className="space-y-3">
      <Skeleton className="h-6 w-44" />
      <ul className="bg-card divide-y rounded-lg border">
        {Array.from({ length: rowCount }, (_, rowIndex) => (
          <li key={rowIndex} className={VIGIL_ROW_GRID_CLASS}>
            <Skeleton className="size-4 rounded-full" />
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className={cn('h-3 w-32', VIGIL_ROW_LINE_CLASS)} />
            <Skeleton
              className={cn('h-4 w-56 max-w-full', VIGIL_ROW_LINE_CLASS)}
            />
            <Skeleton
              className={cn('h-4 w-14 justify-self-end', VIGIL_ROW_AGE_CLASS)}
            />
            <div className={cn('-mr-2 size-9', VIGIL_ROW_DETAILS_CLASS)} />
          </li>
        ))}
      </ul>
    </div>
  ))
})
