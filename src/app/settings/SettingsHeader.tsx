import { memo } from 'react'

import { PageHeader } from '@/components/Layout/PageHeader'

/** Title of `/settings`. Rendered by the page and by its skeleton. */
export const SettingsHeader = memo(function SettingsHeader() {
  return (
    <PageHeader
      title="Settings"
      description="Each change is saved at once, in this browser."
    />
  )
})
