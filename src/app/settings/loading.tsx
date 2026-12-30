import { memo } from 'react'

import {
  PAGE_FRAME_CLASS,
  PAGE_SECTION_TITLE_CLASS,
} from '@/components/Layout/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'

import { PageSwitchSection } from './PageSwitchSection'
import { SettingsHeader } from './SettingsHeader'
import { SeveralBoardsSection } from './SeveralBoardsSection'

/** Skeleton of `/settings`, in the shape of {@link SettingsClient}. */
const Loading = memo(function Loading() {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <p role="status" className="sr-only">
        Loading settings
      </p>
      <SettingsHeader />
      <div className="max-w-2xl space-y-6">
        <section className="space-y-3">
          <h2 className={PAGE_SECTION_TITLE_CLASS}>Display</h2>
          <div className="bg-card flex items-center justify-between gap-6 rounded-lg border p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-88 max-w-full" />
            </div>
            <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
          </div>
        </section>
        <SeveralBoardsSection>
          <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
        </SeveralBoardsSection>
        {(['page', 'onboarding'] as const).map((section) => (
          <PageSwitchSection
            key={section}
            section={section}
            renderSwitch={() => (
              <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
            )}
          />
        ))}
        <Skeleton className="h-9 w-32" />
      </div>
    </div>
  )
})

export default Loading
