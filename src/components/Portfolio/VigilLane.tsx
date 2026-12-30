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
import {
  VIGIL_LANES,
  type VigilEntry,
  type VigilLaneId,
} from '@/lib/portfolio/vigil'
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
  laneId: VigilLaneId
  entries: readonly VigilEntry[]
  /** `false` when GitHub left out an answer: an empty lane then proves nothing. */
  isCertain: boolean
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * One lane of the page `/vigil`: its title, how many repositories stand in it,
 * and their rows. An empty one stays and says what that means.
 *
 * Rendered by {@link VigilPage}.
 *
 * @example
 * <VigilLane laneId="build-red" entries={entries} isCertain onOpenDetails={openDetails} />
 */
export const VigilLane = memo(function VigilLane({
  laneId,
  entries,
  isCertain,
  onOpenDetails,
}: VigilLaneProps) {
  const titleId = useId()
  const lane = VIGIL_LANES.find(({ id }) => id === laneId)
  const { Icon, color } = MARK_OF_LANE[laneId]

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2
        id={titleId}
        className={cn(PAGE_SECTION_TITLE_CLASS, 'flex items-center gap-2')}
      >
        <Icon className={cn('size-4 shrink-0', color)} aria-hidden />
        {lane?.title}{' '}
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
          {isCertain ? lane?.emptyText : UNCERTAIN_TEXT}
        </p>
      )}
    </section>
  )
})
