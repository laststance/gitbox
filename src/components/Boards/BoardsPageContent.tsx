'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { memo } from 'react'

import { PAGE_FRAME_CLASS, PageHeaderRow } from '@/components/Layout/PageHeader'
import { useMockPage } from '@/components/Onboarding/mock-page-context'
import { Button } from '@/components/ui/button'
import type { Tables } from '@/lib/supabase/types'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

import { BoardGrid } from './BoardGrid'
import { BoardsPageHeader } from './BoardsPageHeader'
import type { BoardSummary } from './summarize-boards'

interface BoardsPageContentProps {
  /** What the user wrote above the list, `null` for the texts of GitBox. */
  texts: { title: string | null; subtitle: string | null }
  boards: Tables<'board'>[]
  /** What is on each board, by board id. */
  summaries: Record<string, BoardSummary>
}

/**
 * All of `/boards`: the texts, "Create Board" and the list.
 *
 * Rendered by the page and, with mock boards, by {@link OnboardingRun}: both show
 * the same.
 *
 * @example
 * <BoardsPageContent texts={{ title: null, subtitle: null }} boards={boards} summaries={summaries} />
 */
export const BoardsPageContent = memo(function BoardsPageContent({
  texts,
  boards,
  summaries,
}: BoardsPageContentProps) {
  const isMockPage = useMockPage() !== null

  return (
    <div className={PAGE_FRAME_CLASS}>
      {/* Below 640px the button stands under the texts, as the buttons of a
          board's header do: beside a button of 143px a phone leaves the
          title 120px, less than one ordinary word. */}
      <PageHeaderRow
        action={
          // self-start: in the column it keeps its own width
          <Button asChild>
            <Link
              href="/boards/new"
              className="self-start sm:self-auto"
              // An onboarding asks the server for nothing
              prefetch={isMockPage ? false : undefined}
            >
              <Plus />
              Create Board
            </Link>
          </Button>
        }
      >
        <BoardsPageHeader
          initialTitle={texts.title}
          initialSubtitle={texts.subtitle}
        />
      </PageHeaderRow>

      {/* Boards Grid with rename/delete support */}
      <BoardGrid initialBoards={boards} summaries={summaries} />
    </div>
  )
}, areServerRenderedPropsEqual)
