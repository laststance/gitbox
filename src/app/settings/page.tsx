/**
 * Settings Page
 *
 * How GitBox looks in this browser, whether a repository can be on several
 * boards, and which pages the user has. The theme is chosen in the sidebar.
 */

import * as Sentry from '@sentry/nextjs'
import type { Metadata } from 'next'

import { readIsAllowedOnSeveralBoards } from '@/lib/actions/repo-card-duplicates'
import { requireClaims } from '@/lib/auth/require-claims'

import { SettingsClient } from './SettingsClient'

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Customize your GitBox experience',
}

export default async function SettingsPage() {
  const { supabase, claims } = await requireClaims()
  // Before the read: a save that ends while it runs is later, and right
  const at = Date.now()
  const severalBoards = await readIsAllowedOnSeveralBoards(
    supabase,
    claims.sub,
  ).then(
    (isAllowed) => ({ isAllowed, at }),
    (error: unknown) => {
      // The rest of the page works without it
      Sentry.captureException(error, {
        extra: { context: 'Load settings', userId: claims.sub },
      })
      return null
    },
  )

  return <SettingsClient severalBoards={severalBoards} />
}
