/**
 * Account Layout Client Component
 *
 * Client wrapper for Sidebar and content
 * Applies theme for authenticated users
 */

'use client'

import type React from 'react'
import { memo } from 'react'

import { PageSwitchesProvider } from '@/components/PageSwitches'
import { Sidebar } from '@/components/Sidebar'
import { ThemeApplicator } from '@/components/ThemeApplicator'
import type { PageSwitches } from '@/lib/page-switches/model'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

interface AccountLayoutClientProps {
  children: React.ReactNode
  userName?: string
  userAvatar?: string
  /** Which pages the user has turned off, read by the layout. */
  pageSwitches: PageSwitches
}

export const AccountLayoutClient = memo(function AccountLayoutClient({
  children,
  userName,
  userAvatar,
  pageSwitches,
}: AccountLayoutClientProps) {
  return (
    <PageSwitchesProvider switches={pageSwitches}>
      <ThemeApplicator />
      <div className="flex h-screen">
        {/* Sidebar */}
        <Sidebar userName={userName} userAvatar={userAvatar} />

        {/* Main Content */}
        <main className="bg-background flex-1 overflow-auto">{children}</main>
      </div>
    </PageSwitchesProvider>
  )
}, areServerRenderedPropsEqual)
