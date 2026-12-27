import { memo } from 'react'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { SELECTABLE_PRESET_IDS } from '@/lib/constants/board-presets'

import { NewBoardHeader } from './NewBoardHeader'

/**
 * Skeleton of `/boards/new`: the name, then a card for each preset. Without a
 * file of its own the page would show the one of `/boards`, a grid of boards.
 */
const Loading = memo(function Loading() {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <p role="status" className="sr-only">
        Loading the form…
      </p>
      <NewBoardHeader />
      <div className="max-w-2xl space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {SELECTABLE_PRESET_IDS.map((presetId) => (
              <Skeleton key={presetId} className="h-40" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
})

export default Loading
