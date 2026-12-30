/**
 * Boards List Page (Home Screen)
 *
 * First screen after login
 * - Display all user boards with rename/delete actions
 * - Create new board
 */

import * as Sentry from '@sentry/nextjs'
import type { Metadata } from 'next'

import { BoardsPageContent } from '@/components/Boards'
import { OnboardingHost } from '@/components/Onboarding'
import { requireClaims } from '@/lib/auth/require-claims'

import { loadBoardSummaries } from './load-board-summaries'

export const metadata: Metadata = {
  title: 'My Boards',
  description: 'Manage your GitHub repositories in Kanban format',
}

export default async function BoardsPage() {
  const { supabase, claims } = await requireClaims()

  // Fetch boards, what is on them and user settings in parallel
  const [boardsResult, settingsResult, summaries] = await Promise.all([
    supabase
      .from('board')
      .select('*')
      .eq('user_id', claims.sub)
      .order('position', { ascending: true }),
    supabase
      .from('user_settings')
      .select('boards_page_title, boards_page_subtitle')
      .eq('user_id', claims.sub)
      .maybeSingle(),
    loadBoardSummaries(supabase, claims.sub),
  ])

  // An empty list would say that the user has no boards. The error page says
  // that they could not be read; Next.js reports the error to Sentry
  if (boardsResult.error) {
    throw new Error('The boards could not be read', {
      cause: boardsResult.error,
    })
  }

  if (settingsResult.error) {
    Sentry.captureException(settingsResult.error, {
      extra: { context: 'Fetch user settings', userId: claims.sub },
    })
  }

  const texts = {
    title: settingsResult.data?.boards_page_title ?? null,
    subtitle: settingsResult.data?.boards_page_subtitle ?? null,
  }

  return (
    <OnboardingHost pageId="boards" boardsPageTexts={texts}>
      <BoardsPageContent
        texts={texts}
        boards={boardsResult.data}
        summaries={summaries}
      />
    </OnboardingHost>
  )
}
