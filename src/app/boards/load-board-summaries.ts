import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'

import {
  summarizeBoards,
  type BoardSummary,
} from '@/components/Boards/summarize-boards'
import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import type { Database } from '@/lib/supabase/types'
import { readEveryRow } from '@/lib/utils/read-every-row'

/**
 * What is on each board of a user, for the board list and the favorites.
 *
 * Called by both pages next to their query for the boards. A list without
 * summaries is still a list, so a failure is reported and not thrown.
 *
 * @param supabase - The client of the signed-in user.
 * @param userId - The user (`claims.sub`).
 * @returns The summaries by board id, or an empty object when a read failed.
 * @example
 * await loadBoardSummaries(supabase, claims.sub)
 * // => { '3f78…': { cardCount: 12, columns: [{ name: 'web', … }], updatedAt: '2026-12-23T…' } }
 */
export async function loadBoardSummaries(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<string, BoardSummary>> {
  try {
    const [columns, cards] = await Promise.all([
      readEveryRow((from, to) =>
        supabase
          .from('statuslist')
          .select(
            'id, board_id, name, color, grid_row, grid_col, updated_at, board!inner(user_id)',
          )
          .eq('board.user_id', userId)
          .order('id', { ascending: true })
          .range(from, to),
      ),
      readEveryRow((from, to) =>
        supabase
          .from('repocard')
          .select(
            `board_id, status_id, github_repo_id, created_at, updated_at, ${BOARD_OF_CARD_RELATION}!inner(user_id)`,
          )
          .eq('board.user_id', userId)
          .order('id', { ascending: true })
          .range(from, to),
      ),
    ])
    return summarizeBoards(columns, cards)
  } catch (error) {
    Sentry.captureException(error, {
      extra: { context: 'Load board summaries', userId },
    })
    return {}
  }
}
