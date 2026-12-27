'use client'

import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import {
  describeCi,
  describeLastHumanCommit,
  isPushWithoutHuman,
} from '@/lib/portfolio/health'
import type { DefaultBranch, PortfolioRepository } from '@/lib/portfolio/model'

interface DefaultBranchTextProps {
  defaultBranch: DefaultBranch
}

/**
 * What CI says, in every state: `CI passing`, `No CI`, `CI unavailable`.
 *
 * A placeholder while GitHub's answer is on its way. Rendered by
 * {@link CompareTable} and {@link RepositoryDetailsPanel}; a list has
 * {@link CiFailingBadge}.
 *
 * @example
 * <CiText defaultBranch={repository.defaultBranch} />
 */
export const CiText = memo(function CiText({
  defaultBranch,
}: DefaultBranchTextProps) {
  if (defaultBranch.status === 'loading')
    return <Skeleton className="h-4 w-20 max-w-full" />
  return (
    <span className="whitespace-nowrap">
      {describeCi(
        defaultBranch.status === 'known' ? defaultBranch.ci : 'unavailable',
      )}
    </span>
  )
})

/**
 * When a person last committed to the default branch, whatever the last push
 * says: `Human commit 8mo ago`, `No human commit in the last 10`.
 *
 * Rendered by {@link CompareTable} and {@link RepositoryDetailsPanel}.
 *
 * @example
 * <LastHumanCommitText defaultBranch={repository.defaultBranch} />
 */
export const LastHumanCommitText = memo(function LastHumanCommitText({
  defaultBranch,
}: DefaultBranchTextProps) {
  if (defaultBranch.status === 'loading')
    return <Skeleton className="h-4 w-32 max-w-full" />
  return (
    <span>
      {describeLastHumanCommit(
        defaultBranch.status === 'known'
          ? defaultBranch.lastHumanCommit
          : { status: 'unavailable' },
      )}
    </span>
  )
})

/**
 * The last human commit beside the last push of a list, only where the push
 * looks fresher than it ({@link isPushWithoutHuman}): a bot pushed, or
 * somebody pushed to another branch. Nothing for the others.
 *
 * Rendered by {@link RepositoryRow}, {@link FocusCard} and
 * {@link CockpitCard}.
 *
 * @example
 * <OlderHumanCommit repository={repository} /> // Human commit 8mo ago
 */
export const OlderHumanCommit = memo(function OlderHumanCommit({
  repository,
  className,
}: {
  repository: PortfolioRepository
  className?: string
}) {
  const { defaultBranch } = repository
  if (defaultBranch.status !== 'known' || !isPushWithoutHuman(repository)) {
    return null
  }
  return (
    <span className={className}>
      {describeLastHumanCommit(defaultBranch.lastHumanCommit)}
    </span>
  )
})
