import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'

import {
  summarizeBoards,
  type BoardSummary,
} from '@/components/Boards/summarize-boards'
import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import type { Database } from '@/lib/supabase/types'
import { readEveryRow } from '@/lib/utils/read-every-row'
import { settleWithin } from '@/lib/utils/settle-within'

/** The list of boards does not wait longer than this for what is on them. */
const BOARD_SUMMARIES_TIME_LIMIT_MS = 3_000

/**
 * What is on each board of a user, for the board list and the favorites.
 *
 * Called by both pages next to their query for the boards. A list without
 * summaries is still a list, so a failure is reported and not thrown, and
 * the pages wait no longer than {@link BOARD_SUMMARIES_TIME_LIMIT_MS}.
 *
 * @param supabase - The client of the signed-in user.
 * @param userId - The user (`claims.sub`).
 * @returns The summaries by board id, or an empty object when a read failed
 *   or took too long.
 * @example
 * await loadBoardSummaries(supabase, claims.sub)
 * // => { '3f78…': { cardCount: 12, columns: [{ name: 'web', … }], updatedAt: '2026-12-23T…' } }
 */
export async function loadBoardSummaries(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Record<string, BoardSummary>> {
  const outcome = await settleWithin(
    Promise.all([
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
    ]),
    BOARD_SUMMARIES_TIME_LIMIT_MS,
  )
  if (outcome.status !== 'answered') {
    const error =
      outcome.status === 'failed'
        ? outcome.error
        : new Error('The board summaries took too long')
    Sentry.captureException(error, {
      extra: { context: 'Load board summaries', userId },
    })
    return {}
  }
  const [columns, cards] = outcome.answer
  return summarizeBoards(columns, cards)
}
