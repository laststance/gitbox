import { memo } from 'react'

import { RepositoryRowSkeletons } from '@/components/Portfolio/RepositoryRowSkeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton of Repository Inbox, in the shape of {@link RepositoryInbox}.
 * Shown while GitHub is asked for the repositories.
 */
const Loading = memo(function Loading() {
  return (
    <div className="@container container mx-auto px-4 py-8">
      <p role="status" className="sr-only">
        Loading your repositories…
      </p>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold">Repository Inbox</h1>
          <p className="text-muted-foreground mt-2 @max-lg:mt-1 @max-lg:text-sm">
            Decide what to work on, keep or set aside.
          </p>
        </div>
        <div className="w-56 space-y-2 @max-lg:w-full">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-1.5 w-full" />
        </div>
      </div>
      <div className="mt-6 flex gap-6 overflow-hidden border-b py-3">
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
