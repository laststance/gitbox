import { memo } from 'react'

import { PageHeader } from '@/components/Layout/PageHeader'

/** Title of `/boards/new`. Rendered by the page and by its skeleton. */
export const NewBoardHeader = memo(function NewBoardHeader() {
  return (
    <PageHeader
      title="Create New Board"
      description="Give your board a name and choose a template"
    />
  )
})
