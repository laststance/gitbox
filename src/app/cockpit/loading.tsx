import { memo } from 'react'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { CockpitCardSkeletons } from '@/components/Portfolio/CockpitCardSkeletons'
import {
  COCKPIT_GRID_CLASS,
  CockpitHeader,
} from '@/components/Portfolio/CockpitLayout'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton of Project Cockpit, in the shape of {@link ProjectCockpit}. Shown
 * while GitHub is asked for the repositories.
 */
const Loading = memo(function Loading() {
  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <p role="status" className="sr-only">
        Loading your repositories…
      </p>
      <CockpitHeader />
      <div className="flex gap-6 overflow-hidden border-b py-3">
        <Skeleton className="h-4 w-16 shrink-0" />
        <Skeleton className="h-4 w-32 shrink-0" />
        <Skeleton className="h-4 w-20 shrink-0" />
      </div>
      <div className="flex flex-wrap gap-2 py-4">
        <Skeleton className="h-9 flex-1 basis-56" />
        <Skeleton className="h-9 w-44" />
      </div>
      <ul className={COCKPIT_GRID_CLASS}>
        <CockpitCardSkeletons />
      </ul>
    </div>
  )
})

export default Loading
