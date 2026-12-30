import { memo } from 'react'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { VigilHeader } from '@/components/Portfolio/VigilHeader'
import { VigilRowSkeletons } from '@/components/Portfolio/VigilRowSkeletons'

/**
 * Skeleton of Vigil, in the shape of {@link VigilPage}. Shown while GitHub is
 * asked for the repositories.
 */
const Loading = memo(function Loading() {
  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <VigilHeader status="Loading your repositories…" />
      <div className="space-y-8">
        <VigilRowSkeletons />
      </div>
    </div>
  )
})

export default Loading
