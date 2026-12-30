'use client'

import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import {
  isAnswered,
  isSetAside,
  matchVigilLanes,
  VIGIL_LANES,
  type VigilFacts,
} from '@/lib/portfolio/vigil'

import { PanelSection } from './RepositoryDetailsPanel'

/**
 * The part "Vigil" of the details: every lane the repository matches, and why.
 *
 * It says more than the health beside it: a workflow that failed on a schedule
 * leaves "CI passing" there. Rendered by {@link VigilPage} inside
 * {@link RepositoryDetailsPanel}.
 *
 * @example
 * <VigilSection repository={repository} facts={facts} />
 */
export const VigilSection = memo(function VigilSection({
  repository,
  facts,
}: {
  repository: PortfolioRepository
  /** `null` while GitHub's answer is on its way. */
  facts: VigilFacts | null
}) {
  if (!facts) {
    return (
      <PanelSection title="Vigil">
        <Skeleton className="h-4 w-56 max-w-full" />
      </PanelSection>
    )
  }

  const matches = matchVigilLanes(facts)
  const remarks = [
    matches.length === 0 && isAnswered(facts) && 'Nothing to triage.',
    !isAnswered(facts) && 'GitHub did not answer everything about it.',
    matches.length > 0 &&
      isSetAside(repository) &&
      `It is quiet all the same, because its stage is ${repository.stage}.`,
  ].filter(Boolean)

  return (
    <PanelSection title="Vigil">
      {matches.length > 0 && (
        <ul className="space-y-1 text-sm">
          {matches.map(({ laneId, reason }) => (
            <li key={laneId} className="wrap-anywhere">
              <span className="font-medium">
                {VIGIL_LANES.find(({ id }) => id === laneId)?.title}
              </span>
              <span className="text-muted-foreground"> · {reason}</span>
            </li>
          ))}
        </ul>
      )}
      {remarks.length > 0 && (
        <p className="text-muted-foreground text-sm">{remarks.join(' ')}</p>
      )}
    </PanelSection>
  )
})
