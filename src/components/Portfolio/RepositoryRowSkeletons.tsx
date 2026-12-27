import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import {
  ROW_DETAILS_CLASS,
  ROW_GRID_CLASS,
  ROW_STAGE_CLASS,
} from './repository-row-layout'

/** Rows that fill a window of ordinary height. */
const SKELETON_ROWS = 8

/**
 * Placeholders in the shape of {@link RepositoryRow}.
 *
 * Shown by the skeleton of the page and by {@link RepositoryInbox} while a
 * view waits for the counts.
 *
 * @example
 * <ul className="divide-y"><RepositoryRowSkeletons /></ul>
 */
export const RepositoryRowSkeletons = memo(function RepositoryRowSkeletons() {
  return Array.from({ length: SKELETON_ROWS }, (_, index) => (
    <li key={index} aria-hidden className={ROW_GRID_CLASS}>
      <Skeleton className="size-4 rounded-sm" />
      <div className="space-y-2">
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="col-span-2 col-start-2 flex flex-wrap gap-4 @4xl:contents">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-24" />
      </div>
      <Skeleton className={cn('h-9 w-36', ROW_STAGE_CLASS)} />
      <div className={cn('size-9', ROW_DETAILS_CLASS)} />
    </li>
  ))
})
