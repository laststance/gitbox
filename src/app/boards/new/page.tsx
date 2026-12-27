/**
 * Create New Board Page
 *
 * PRD: Board creation screen
 * - Board name input
 * - Theme selection (14 themes)
 */

import type { Metadata } from 'next'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { requireClaims } from '@/lib/auth/require-claims'

import { CreateBoardForm } from './CreateBoardForm'
import { NewBoardHeader } from './NewBoardHeader'

export const metadata: Metadata = {
  title: 'Create Board',
  description: 'Create a new Kanban board for your GitHub repositories',
}

export default async function NewBoardPage() {
  await requireClaims()

  return (
    <div className={PAGE_FRAME_CLASS}>
      <NewBoardHeader />
      <div className="max-w-2xl">
        <CreateBoardForm />
      </div>
    </div>
  )
}
