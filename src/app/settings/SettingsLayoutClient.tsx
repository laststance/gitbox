'use client'

import type React from 'react'
import { memo } from 'react'

import { PageSwitchesProvider } from '@/components/PageSwitches'
import { Sidebar } from '@/components/Sidebar'
import { ThemeApplicator } from '@/components/ThemeApplicator'
import type { PageSwitches } from '@/lib/page-switches/model'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

interface SettingsLayoutClientProps {
  children: React.ReactNode
  userName?: string
  userAvatar?: string
  /** Which pages the user has turned off, read by the layout. */
  pageSwitches: PageSwitches
}

/**
 * Settings layout chrome: sidebar beside the page.
 *
 * Copied from {@link AccountLayoutClient} so `/settings` is a sibling of
 * the sidebar. A sidebar that lies over the page can then set `inert` on
 * `main`. {@link areServerRenderedPropsEqual} keeps the client tree when
 * the server sends the layout again.
 */
export const SettingsLayoutClient = memo(function SettingsLayoutClient({
  children,
  userName,
  userAvatar,
  pageSwitches,
}: SettingsLayoutClientProps) {
  return (
    <PageSwitchesProvider switches={pageSwitches}>
      <ThemeApplicator />
      <div className="flex h-screen">
        <Sidebar userName={userName} userAvatar={userAvatar} />
        <main className="bg-background flex-1 overflow-auto">{children}</main>
      </div>
    </PageSwitchesProvider>
  )
}, areServerRenderedPropsEqual)
