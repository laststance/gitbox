import { memo } from 'react'

import { PAGE_FRAME_CLASS, PageHeader } from '@/components/Layout/PageHeader'
import { RepositoryRowSkeletons } from '@/components/Portfolio/RepositoryRowSkeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton of Repository Inbox, in the shape of {@link RepositoryInbox}.
 * Shown while GitHub is asked for the repositories.
 */
const Loading = memo(function Loading() {
  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <p role="status" className="sr-only">
        Loading your repositories…
      </p>
      <PageHeader
        title="Repository Inbox"
        description="Decide what to work on, keep or set aside."
        action={
          <div className="w-56 shrink-0 space-y-2 max-sm:w-full">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-1.5 w-full" />
          </div>
        }
      />
      <div className="flex gap-6 overflow-hidden border-b py-3">
        {[16, 32, 32, 32, 24, 28, 24].map((width, index) => (
          <Skeleton
            key={index}
            className="h-4 shrink-0"
            style={{ width: `${width * 0.25}rem` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2 py-4">
        <Skeleton className="h-9 flex-1 basis-56 @max-lg:basis-full" />
        <Skeleton className="h-9 w-32 @max-lg:w-auto @max-lg:flex-1" />
        <Skeleton className="h-9 w-44 @max-lg:w-auto @max-lg:flex-1" />
      </div>
      <div className="bg-card rounded-lg border">
        <div className="flex min-h-[53px] items-center gap-3 border-b px-4 @4xl:gap-4 pointer-coarse:min-h-[61px]">
          <Skeleton className="size-4 rounded-sm" />
          <Skeleton className="h-4 w-28" />
        </div>
        <ul className="divide-y">
          <RepositoryRowSkeletons />
        </ul>
      </div>
    </div>
  )
})

export default Loading
