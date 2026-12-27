import { memo } from 'react'

import { BoardCardSkeletons } from '@/components/Boards/BoardCardSkeletons'
import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'

import { FavoritesHeader } from './FavoritesHeader'

/**
 * Skeleton of `/boards/favorites`. Without a file of its own the page would
 * show the one of `/boards`, with another title.
 */
const Loading = memo(function Loading() {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <p role="status" className="sr-only">
        Loading your favorite boards…
      </p>
      <FavoritesHeader />
      <BoardCardSkeletons />
    </div>
  )
})

export default Loading
