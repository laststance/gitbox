import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

/**
 * Placeholders in the shape of {@link FocusCard}. Shown by the skeleton of
 * the page, and by {@link FocusColumn} while the order of its cards depends
 * on counts that are on their way.
 *
 * @example
 * <ul className="space-y-3"><FocusCardSkeletons count={2} /></ul>
 */
export const FocusCardSkeletons = memo(function FocusCardSkeletons({
  count,
}: {
  count: number
}) {
  return Array.from({ length: count }, (_, index) => (
    <li
      key={index}
      aria-hidden
      className="bg-card compact:p-3 compact:space-y-2 space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <Skeleton className="h-5 w-40 max-w-full" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-4 w-48 max-w-full" />
      <div className="flex justify-between">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-20" />
      </div>
    </li>
  ))
})
