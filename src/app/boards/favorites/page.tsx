/**
 * Favorites Page
 *
 * Displays boards marked as favorites for quick access.
 * Server component that fetches favorite boards from Supabase.
 */

import { Star } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { BoardGrid } from '@/components/Boards'
import { Button } from '@/components/ui/button'
import { requireClaims } from '@/lib/auth/require-claims'
import { ROUTES } from '@/lib/constants/routes'

import { loadBoardSummaries } from '../load-board-summaries'

export const metadata: Metadata = {
  title: 'Favorites',
  description: 'Your starred boards for quick access',
}

export default async function FavoritesPage() {
  const { supabase, claims } = await requireClaims()

  // Fetch favorite boards and what is on them
  const [{ data: boards, error }, summaries] = await Promise.all([
    supabase
      .from('board')
      .select('*')
      .eq('user_id', claims.sub)
      .eq('is_favorite', true)
      .order('updated_at', { ascending: false }),
    loadBoardSummaries(supabase, claims.sub),
  ])

  // "No favorite boards yet" would be wrong: the error page of this folder says
  // that they could not be read. Next.js reports the error to Sentry
  if (error) {
    throw new Error('The favorite boards could not be read', { cause: error })
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-foreground text-3xl font-bold">
            Favorite Boards
          </h1>
          <p className="text-muted-foreground mt-2">
            Your starred boards for quick access
          </p>
        </div>

        <Button asChild variant="outline">
          <Link href={ROUTES.BOARDS}>Back to Boards</Link>
        </Button>
      </div>

      {/* Empty State */}
      {boards.length === 0 ? (
        <FavoritesEmptyState />
      ) : (
        <BoardGrid
          initialBoards={boards}
          summaries={summaries}
          enableDnD={false}
        />
      )}
    </div>
  )
}

/**
 * Empty state component for when there are no favorite boards.
 */
function FavoritesEmptyState() {
  return (
    <div className="border-border bg-muted flex flex-col items-center justify-center rounded-lg border-2 border-dashed py-16">
      <div className="bg-favorite/15 rounded-full p-4">
        <Star className="text-favorite h-10 w-10" />
      </div>
      <h2 className="text-foreground mt-6 text-xl font-medium">
        No favorite boards yet
      </h2>
      <p className="text-muted-foreground mt-2 max-w-md text-center">
        Press the star of a board in Boards to see it here.
      </p>
      <Button asChild className="mt-6">
        <Link href={ROUTES.BOARDS}>Go to Boards</Link>
      </Button>
    </div>
  )
}
