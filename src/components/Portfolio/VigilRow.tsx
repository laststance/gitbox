'use client'

import { ChevronRight, Lock } from 'lucide-react'
import { memo } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { describeDaysAgo } from '@/lib/portfolio/health'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import type { VigilFacts } from '@/lib/portfolio/vigil'
import { cn } from '@/lib/utils'

import { CiMark } from './CiMark'
import {
  VIGIL_ROW_AGE_CLASS,
  VIGIL_ROW_DETAILS_CLASS,
  VIGIL_ROW_GRID_CLASS,
  VIGIL_ROW_LINE_CLASS,
} from './vigil-row-layout'
import { WeekBand } from './WeekBand'

interface VigilRowProps {
  repository: PortfolioRepository
  facts: VigilFacts
  /** Why it stands in its lane. `null` for a quiet one. */
  reason: string | null
  /** The titles of the other lanes it matches. */
  also: readonly string[]
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * One repository of the page `/vigil`.
 *
 * The whole row opens the details: the button at its end is stretched over it.
 * The page finds a row by `data-repository-id` and that button by
 * `data-row-control`. Rendered by {@link VigilLane} and, for the quiet ones, by
 * {@link VigilPage}.
 *
 * @example
 * <VigilRow
 *   repository={repository}
 *   facts={facts}
 *   reason="No CI"
 *   also={["Looks maintained — isn't"]}
 *   onOpenDetails={openDetails}
 * />
 */
export const VigilRow = memo(function VigilRow({
  repository,
  facts,
  reason,
  also,
  onOpenDetails,
}: VigilRowProps) {
  const { fullName, visibility } = repository
  const { commits } = facts

  return (
    <li
      data-repository-id={repository.id}
      className={cn(
        VIGIL_ROW_GRID_CLASS,
        // The keys J and K lead from row to row: the whole row shows where
        'group hover:bg-muted/25 has-focus-visible:bg-muted/25 relative text-sm',
      )}
    >
      <CiMark facts={facts} />

      <div className="wrap-anywhere">
        <h3 className="inline pr-1 group-hover:underline">
          <span className="text-muted-foreground">
            {repository.owner}/{/* Else a line ends inside an ordinary name */}
            <wbr />
          </span>
          <span className="font-medium">{repository.name}</span>
        </h3>{' '}
        {visibility !== 'public' && (
          <Lock
            role="img"
            aria-label={visibility === 'internal' ? 'Internal' : 'Private'}
            className="text-muted-foreground inline size-3.5 align-[-0.125em]"
          />
        )}
      </div>

      {commits.status === 'known' ? (
        <WeekBand weeks={commits.weeks} className={VIGIL_ROW_LINE_CLASS} />
      ) : (
        <span className={cn('@max-4xl:hidden', VIGIL_ROW_LINE_CLASS)} />
      )}

      {/* Empty in a quiet row: a column of the wide list, no line of its own */}
      <div
        className={cn(
          'space-y-1 wrap-anywhere @max-4xl:empty:hidden',
          VIGIL_ROW_LINE_CLASS,
        )}
      >
        {reason !== null && <p>{reason}</p>}
        {also.length > 0 && (
          // No paragraph: a badge is a block
          <div className="text-muted-foreground flex flex-wrap items-center gap-1">
            Also:
            {also.map((title) => (
              <Badge
                key={title}
                variant="outline"
                className="text-foreground py-0 font-normal"
              >
                {title}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <span
        className={cn(
          // On a phone "No real commit" takes two lines: the name needs the room
          'text-muted-foreground text-right whitespace-nowrap @max-md:max-w-16 @max-md:whitespace-normal',
          VIGIL_ROW_AGE_CLASS,
        )}
      >
        {commits.status === 'known' &&
          (commits.lastRealCommit
            ? describeDaysAgo(commits.lastRealCommit.daysAgo)
            : 'No real commit')}
      </span>

      <Button
        data-row-control="details"
        variant="ghost"
        size="icon"
        className={cn(
          // The button itself is not `relative`: the row is what it covers
          'text-muted-foreground -mr-2 cursor-pointer after:absolute after:inset-0 focus-visible:ring-2',
          VIGIL_ROW_DETAILS_CLASS,
        )}
        aria-label={`Details of ${fullName}`}
        onClick={() => onOpenDetails(repository)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </li>
  )
})
