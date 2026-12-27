/**
 * Boards List Page (Home Screen)
 *
 * First screen after login
 * - Display all user boards with rename/delete actions
 * - Create new board
 */

import * as Sentry from '@sentry/nextjs'
import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { BoardGrid } from '@/components/Boards'
import { Button } from '@/components/ui/button'
import { requireClaims } from '@/lib/auth/require-claims'

import { BoardsPageHeader } from './BoardsPageHeader'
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

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Below 640px the button stands under the texts, as the buttons of a
          board's header do: beside a button of 143px a phone leaves the
          title 120px, less than one ordinary word. From 640px on they share
          a row with 16px between them. BoardsPageHeader says how its texts
          give way there. */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <BoardsPageHeader
          initialTitle={settingsResult.data?.boards_page_title ?? null}
          initialSubtitle={settingsResult.data?.boards_page_subtitle ?? null}
        />

        {/* Create New Board Button. self-start: in the column it keeps its
            own width */}
        <Button asChild>
          <Link href="/boards/new" className="gap-2 self-start sm:self-auto">
            <Plus className="h-5 w-5" />
            Create Board
          </Link>
        </Button>
      </div>

      {/* Boards Grid with rename/delete support */}
      <BoardGrid initialBoards={boardsResult.data} summaries={summaries} />
    </div>
  )
}
