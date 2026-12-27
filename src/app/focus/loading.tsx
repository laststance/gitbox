import { memo } from 'react'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { FocusBoardHeader } from '@/components/Portfolio/FocusBoardHeader'
import { FocusCardSkeletons } from '@/components/Portfolio/FocusCardSkeletons'
import { Skeleton } from '@/components/ui/skeleton'
import { FOCUS_COLUMNS } from '@/lib/portfolio/focus-board'

/**
 * Skeleton of Focus Board, in the shape of {@link FocusBoard}. Shown while
 * GitHub is asked for the repositories.
 */
const Loading = memo(function Loading() {
  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <p role="status" className="sr-only">
        Loading your repositories…
      </p>
      <FocusBoardHeader />
      <div className="flex flex-wrap gap-2 pb-4">
        <Skeleton className="h-9 flex-1 basis-56 @max-lg:basis-full" />
        <Skeleton className="h-9 w-36 @max-lg:w-auto @max-lg:flex-1" />
        <Skeleton className="h-9 w-32 @max-lg:w-auto @max-lg:flex-1" />
      </div>
      <div className="grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-4">
        {FOCUS_COLUMNS.map(({ name }) => (
          <div
            key={name}
            className="bg-column compact:p-2 min-w-0 rounded-xl border border-transparent p-3"
          >
            <p className="px-1 pb-3 font-medium">{name}</p>
            <ul className="compact:space-y-2 space-y-3">
              <FocusCardSkeletons count={2} />
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
})

export default Loading
