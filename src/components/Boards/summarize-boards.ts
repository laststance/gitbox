import type { Tables } from '@/lib/supabase/types'

/** One column of a board that holds cards, as the board list shows it. */
export interface BoardSummaryColumn {
  id: string
  name: string
  /** `#RRGGBB`, or `null` for a column without a color */
  color: string | null
  cardCount: number
}

/** What the board list says about a board without opening it. */
export interface BoardSummary {
  /** Repositories on the board */
  cardCount: number
  /**
   * The columns that hold cards, in the order of the board. None for a board
   * with one column: it shows its cards without a column
   */
  columns: BoardSummaryColumn[]
  /** The last change of a column or a card, `null` when nothing says when */
  updatedAt: string | null
}

/** The fields of a column the summary reads. */
export type SummarizedColumn = Pick<
  Tables<'statuslist'>,
  'id' | 'board_id' | 'name' | 'color' | 'grid_row' | 'grid_col' | 'updated_at'
>

/** The fields of a card the summary reads. */
export type SummarizedCard = Pick<
  Tables<'repocard'>,
  'board_id' | 'status_id' | 'github_repo_id' | 'created_at' | 'updated_at'
>

/**
 * Counts the cards of each board and finds its last change.
 *
 * Exists because a board in the list showed its name and the day it was made,
 * and nothing about what is on it. Called by {@link loadBoardSummaries}.
 *
 * `board.updated_at` is not used: putting the boards in another order writes
 * all of them. A card without a confirmed GitHub id counts by the day it was
 * added, because the app itself writes such a card now and then to note that
 * it asked GitHub again.
 *
 * @param columns - The columns of all boards.
 * @param cards - The cards of all boards.
 * @returns One summary for each board that has a column, by board id.
 * @example
 * summarizeBoards(
 *   [{ id: 'todo', board_id: 'work', name: 'Todo', color: '#4682b4', grid_row: 0, grid_col: 0, updated_at: '2026-12-01T00:00:00Z' }],
 *   [{ board_id: 'work', status_id: 'todo', github_repo_id: 7, created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-03T00:00:00Z' }],
 * )
 * // => { work: { cardCount: 1, columns: [{ id: 'todo', name: 'Todo', color: '#4682b4', cardCount: 1 }], updatedAt: '2026-12-03T00:00:00Z' } }
 */
export function summarizeBoards(
  columns: readonly SummarizedColumn[],
  cards: readonly SummarizedCard[],
): Record<string, BoardSummary> {
  const cardCountByColumn = new Map<string, number>()
  const cardCountByBoard = new Map<string, number>()
  const lastChangeByBoard = new Map<string, string>()

  /** Keep the later of the known change and this one. */
  const noteChange = (boardId: string, changedAt: string | null): void => {
    if (changedAt === null) return
    const known = lastChangeByBoard.get(boardId)
    if (known === undefined || Date.parse(changedAt) > Date.parse(known)) {
      lastChangeByBoard.set(boardId, changedAt)
    }
  }

  for (const card of cards) {
    cardCountByColumn.set(
      card.status_id,
      (cardCountByColumn.get(card.status_id) ?? 0) + 1,
    )
    cardCountByBoard.set(
      card.board_id,
      (cardCountByBoard.get(card.board_id) ?? 0) + 1,
    )
    noteChange(
      card.board_id,
      card.github_repo_id === null ? card.created_at : card.updated_at,
    )
  }
  const columnCountByBoard = new Map<string, number>()
  for (const column of columns) {
    noteChange(column.board_id, column.updated_at)
    columnCountByBoard.set(
      column.board_id,
      (columnCountByBoard.get(column.board_id) ?? 0) + 1,
    )
  }

  const columnsInBoardOrder = columns.toSorted(
    (left, right) =>
      (left.grid_row ?? 0) - (right.grid_row ?? 0) ||
      (left.grid_col ?? 0) - (right.grid_col ?? 0),
  )
  const summaries: Record<string, BoardSummary> = {}
  for (const column of columnsInBoardOrder) {
    const summary = (summaries[column.board_id] ??= {
      cardCount: cardCountByBoard.get(column.board_id) ?? 0,
      columns: [],
      updatedAt: lastChangeByBoard.get(column.board_id) ?? null,
    })
    const cardCount = cardCountByColumn.get(column.id) ?? 0
    const isOnlyColumn = columnCountByBoard.get(column.board_id) === 1
    // An empty column says nothing about what is on the board, and the name
    // of an only column stands nowhere on it
    if (cardCount > 0 && !isOnlyColumn) {
      summary.columns.push({
        id: column.id,
        name: column.name,
        color: column.color,
        cardCount,
      })
    }
  }
  return summaries
}
