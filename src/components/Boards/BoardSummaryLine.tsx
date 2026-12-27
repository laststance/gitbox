'use client'

import { memo } from 'react'

import { LocalDate } from '@/components/LocalDate'

import type { BoardSummary } from './summarize-boards'

/** Columns named on one board of the list. The rest is a number. */
const SHOWN_COLUMN_LIMIT = 6

interface BoardSummaryLineProps {
  /** What is on the board. Without it only the day it was made is shown */
  summary?: BoardSummary
  /** The day the board was made */
  createdAt: string | null
}

/**
 * What a board of the list holds: how many repositories, when it last
 * changed, and how many stand in each column.
 *
 * Rendered by {@link BoardCard}. Before it a board showed a calendar icon and
 * the day the board was made, without a word that said so.
 *
 * @param summary - Counted by {@link summarizeBoards}.
 * @param createdAt - Shown when there is no summary.
 * @returns
 * - Without a summary: "Created Dec 23, 2026", or nothing when the day is unknown
 * - For an empty board: "No repositories yet"
 * - Else the count with the last change, and the columns that hold cards; a
 *   board with one column names none
 * @example
 * <BoardSummaryLine summary={{ cardCount: 12, columns: [], updatedAt: '2026-12-23T00:00:00Z' }} createdAt={null} />
 */
export const BoardSummaryLine = memo(function BoardSummaryLine({
  summary,
  createdAt,
}: BoardSummaryLineProps) {
  if (summary === undefined) {
    if (createdAt === null) return null
    return (
      <p className="text-muted-foreground mt-1 text-sm">
        Created <LocalDate isoDate={createdAt} dateStyle="medium" />
      </p>
    )
  }
  if (summary.cardCount === 0) {
    return (
      <p className="text-muted-foreground mt-1 text-sm">No repositories yet</p>
    )
  }

  const shownColumns = summary.columns.slice(0, SHOWN_COLUMN_LIMIT)
  const hiddenColumnCount = summary.columns.length - shownColumns.length

  return (
    <>
      {/* Two parts with a gap and no dot between them: on a narrow card the
          second takes a line of its own, and a dot would be left behind */}
      <p className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-sm">
        <span>
          {summary.cardCount}{' '}
          {summary.cardCount === 1 ? 'repository' : 'repositories'}
        </span>
        {summary.updatedAt !== null && (
          <span>
            Updated <LocalDate isoDate={summary.updatedAt} dateStyle="medium" />
          </span>
        )}
      </p>
      {shownColumns.length > 0 && (
        <ul
          className="text-muted-foreground compact:mt-2 mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs"
          aria-label="Repositories in each column"
        >
          {shownColumns.map((column) => (
            <li key={column.id} className="flex min-w-0 items-center gap-2">
              {column.color !== null && (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: column.color }}
                  aria-hidden
                />
              )}
              {/* A column name may be one word of 50 letters */}
              <span className="max-w-40 truncate">{column.name}</span>
              <span className="text-foreground tabular-nums">
                {column.cardCount}
              </span>
            </li>
          ))}
          {hiddenColumnCount > 0 && <li>+{hiddenColumnCount} more</li>}
        </ul>
      )}
    </>
  )
})
