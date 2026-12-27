import { memo } from 'react'

import { BoardCardSkeletons } from '@/components/Boards/BoardCardSkeletons'
import { PAGE_FRAME_CLASS, PageHeaderRow } from '@/components/Layout/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton of `/boards`, in the shape of the page. The user may have written
 * a title of their own, so the title is a bar and not a text.
 */
const Loading = memo(function Loading() {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <p role="status" className="sr-only">
        Loading your boards…
      </p>
      <PageHeaderRow action={<Skeleton className="h-9 w-36 shrink-0" />}>
        <Skeleton className="h-7 w-40 sm:h-8" />
        <Skeleton className="h-5 w-64 max-w-full" />
      </PageHeaderRow>
      <BoardCardSkeletons />
    </div>
  )
})

export default Loading
