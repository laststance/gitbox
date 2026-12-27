import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

import { COCKPIT_CARD_CLASS } from './CockpitLayout'

/** Cards that fill a window of ordinary height. */
const SKELETON_CARDS = 6

/**
 * Placeholders in the shape of {@link CockpitCard}. Shown by the skeleton of
 * the page, and by {@link ProjectCockpit} while a view waits for the counts.
 *
 * @example
 * <ul className="grid gap-4"><CockpitCardSkeletons /></ul>
 */
export const CockpitCardSkeletons = memo(function CockpitCardSkeletons() {
  return Array.from({ length: SKELETON_CARDS }, (_, index) => (
    <li key={index} aria-hidden className={COCKPIT_CARD_CLASS}>
      <div className="flex justify-between gap-3">
        <Skeleton className="h-5 w-40 max-w-full" />
        <Skeleton className="h-5 w-16 shrink-0" />
      </div>
      <Skeleton className="compact:h-14 h-[4.25rem] w-full" />
      <Skeleton className="h-4 w-48 max-w-full" />
      <div className="flex justify-between gap-3">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-9 w-20" />
      </div>
      <div className="border-t pt-2">
        <Skeleton className="h-6 w-56 max-w-full" />
      </div>
    </li>
  ))
})
