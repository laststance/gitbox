'use client'

import { useDroppable } from '@dnd-kit/core'
import { memo, useId } from 'react'

import { NOW_LIMIT, type FocusColumnName } from '@/lib/portfolio/focus-board'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

import { DraggableFocusCard } from './DraggableFocusCard'
import type { FocusCardProps } from './FocusCard'
import { FocusCardSkeletons } from './FocusCardSkeletons'

/** What a column without a card says. */
const EMPTY_TEXT: Record<FocusColumnName, string> = {
  Now: 'Drag a card here, or press Start on one.',
  Waiting: 'Nothing waits for somebody else.',
  Later: 'Nothing is left for later.',
  Shipped: 'Nothing is shipped yet.',
}

/** pt-1: the name of the column would cover the ring of a focused first card. */
const CARD_LIST_CLASS = 'compact:space-y-2 space-y-3 pt-1'

interface FocusColumnProps extends Omit<
  FocusCardProps,
  'repository' | 'isPicked'
> {
  name: FocusColumnName
  /** The cards to show, in their order. */
  repositories: readonly PortfolioRepository[]
  /** Every repository in this column, also those a search or a filter hides. */
  totalCount: number
  /** Their order is not known yet: placeholders stand in for them. */
  isWaiting: boolean
  /** GitHub's ids of what is picked for `Compare`. */
  pickedIds: readonly number[]
}

/**
 * One column of Focus Board, on which a card can be dropped anywhere.
 *
 * `Now` counts every repository in it against the limit; the others count
 * the cards they show. Rendered by {@link FocusBoard}.
 *
 * @example
 * <FocusColumn name="Waiting" repositories={waiting} totalCount={3} isWaiting={false} {...cardProps} />
 */
export const FocusColumn = memo(function FocusColumn({
  name,
  repositories,
  totalCount,
  isWaiting,
  pickedIds,
  ...cardProps
}: FocusColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: name })
  const nameId = useId()

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={nameId}
      className={cn(
        'bg-column compact:p-2 contrast-more:border-border flex min-h-40 min-w-0 flex-col rounded-xl border border-transparent p-3',
        isOver && 'ring-ring ring-2',
      )}
    >
      {/* sticky: Later can be many screens high. The negative margins cover
          the padding, so no card shows around the name */}
      <div
        data-onboarding={name === 'Now' ? 'now' : undefined}
        className="bg-column compact:-mx-2 compact:-mt-2 compact:px-3 compact:pt-2 sticky top-0 z-20 -mx-3 -mt-3 rounded-t-xl px-4 pt-3 pb-2"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 id={nameId} className="font-medium">
            {name}
          </h2>
          <p className="text-muted-foreground text-sm tabular-nums">
            {name === 'Now' ? (
              <>
                <span aria-hidden>
                  {totalCount} / {NOW_LIMIT}
                </span>
                <span className="sr-only">
                  {totalCount} of at most {NOW_LIMIT}
                </span>
              </>
            ) : (
              <>
                {repositories.length}
                <span className="sr-only">
                  {repositories.length === 1 ? ' repository' : ' repositories'}
                </span>
              </>
            )}
          </p>
        </div>
        {name === 'Now' && <LimitMarks count={totalCount} />}
      </div>

      {isWaiting ? (
        <ul className={CARD_LIST_CLASS}>
          {repositories.length > 0 && (
            <li className="text-muted-foreground px-1 text-sm">
              Loading counts…
            </li>
          )}
          <FocusCardSkeletons count={Math.min(repositories.length, 3)} />
        </ul>
      ) : (
        <ul className={CARD_LIST_CLASS}>
          {repositories.map((repository) => (
            <DraggableFocusCard
              key={repository.id}
              columnName={name}
              repository={repository}
              isPicked={pickedIds.includes(repository.id)}
              {...cardProps}
            />
          ))}
        </ul>
      )}
      {repositories.length === 0 && (
        <p className="text-muted-foreground px-1 py-6 text-center text-sm">
          {totalCount > 0 ? 'No repository matches.' : EMPTY_TEXT[name]}
        </p>
      )}
    </section>
  )
})

/** One mark for each place in `Now`. The number beside the name says the same. */
const LimitMarks = memo(function LimitMarks({ count }: { count: number }) {
  return (
    <div aria-hidden className="mt-2 flex gap-1">
      {Array.from({ length: NOW_LIMIT }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-1.5 flex-1 rounded-full',
            index >= count
              ? 'bg-foreground/10'
              : count > NOW_LIMIT
                ? 'bg-warning'
                : 'bg-link',
          )}
        />
      ))}
    </div>
  )
})
