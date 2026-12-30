'use client'

import {
  Bot,
  CircleX,
  EyeOff,
  Hourglass,
  MessageCircleQuestion,
  type LucideIcon,
} from 'lucide-react'
import { memo, useId } from 'react'

import { PAGE_SECTION_TITLE_CLASS } from '@/components/Layout/PageHeader'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import type { VigilLaneId, VigilLanes } from '@/lib/portfolio/vigil'
import { cn } from '@/lib/utils'

import { VigilRow } from './VigilRow'

/** The mark before the title. Only a red build is red. */
const MARK_OF_LANE: Record<VigilLaneId, { Icon: LucideIcon; color: string }> = {
  'build-red': { Icon: CircleX, color: 'text-destructive' },
  waiting: { Icon: MessageCircleQuestion, color: 'text-warning' },
  'automation-broken': { Icon: Bot, color: 'text-warning' },
  'ci-blind': { Icon: EyeOff, color: 'text-muted-foreground' },
  'looks-maintained': { Icon: Hourglass, color: 'text-muted-foreground' },
}

/** What an empty lane says when GitHub left out an answer it is read from. */
const UNCERTAIN_TEXT = 'None among the repositories GitHub answered for'

interface VigilLaneProps {
  lane: VigilLanes['lanes'][number]
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * One lane of the page `/vigil`: its title, how many repositories stand in it,
 * and their rows. An empty one stays and says what that means, which is no good
 * news while a repository above matches it too.
 *
 * Rendered by {@link VigilPage}.
 *
 * @example
 * <VigilLane lane={lanes[0]} onOpenDetails={openDetails} />
 */
export const VigilLane = memo(function VigilLane({
  lane,
  onOpenDetails,
}: VigilLaneProps) {
  const titleId = useId()
  const { id, title, entries } = lane
  const { Icon, color } = MARK_OF_LANE[id]

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2
        id={titleId}
        className={cn(PAGE_SECTION_TITLE_CLASS, 'flex items-center gap-2')}
      >
        <Icon className={cn('size-4 shrink-0', color)} aria-hidden />
        {title}{' '}
        <span className="text-muted-foreground font-normal tabular-nums">
          {entries.length.toLocaleString('en-US')}
        </span>
      </h2>
      {entries.length > 0 ? (
        <ul className="bg-card divide-y overflow-hidden rounded-lg border">
          {entries.map(({ repository, facts, reason, also }) => (
            <VigilRow
              key={repository.id}
              repository={repository}
              facts={facts}
              reason={reason}
              also={also}
              onOpenDetails={onOpenDetails}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          {describeEmptyLane(lane)}
        </p>
      )}
    </section>
  )
})

function describeEmptyLane({
  emptyText,
  listedAboveCount,
  isCertain,
}: VigilLaneProps['lane']): string {
  if (listedAboveCount === 1)
    return 'The repository that matches is listed above'
  if (listedAboveCount > 1) {
    return `The ${listedAboveCount.toLocaleString('en-US')} repositories that match are listed above`
  }
  return isCertain ? emptyText : UNCERTAIN_TEXT
}
