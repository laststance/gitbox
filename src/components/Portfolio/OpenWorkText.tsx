'use client'

import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import type { OpenWork } from '@/lib/portfolio/model'

/**
 * How many issues and pull requests of a repository are open.
 *
 * A count that is missing is never a 0: a placeholder stands there while the
 * counts are on their way, and "Counts unavailable" when GitHub did not give
 * them. Rendered by {@link RepositoryRow}, {@link CompareTable} and
 * {@link RepositoryDetailsPanel}.
 *
 * @example
 * <OpenWorkText openWork={{ status: 'known', issues: 1, pullRequests: 3 }} />
 * // 1 issue · 3 PRs
 */
export const OpenWorkText = memo(function OpenWorkText({
  openWork,
}: {
  openWork: OpenWork
}) {
  if (openWork.status === 'loading') return <Skeleton className="h-4 w-24" />
  if (openWork.status === 'unavailable') return <span>Counts unavailable</span>

  const { issues, pullRequests } = openWork
  return (
    <span className="whitespace-nowrap tabular-nums">
      {issues.toLocaleString('en-US')} {issues === 1 ? 'issue' : 'issues'} ·{' '}
      {pullRequests.toLocaleString('en-US')} {pullRequests === 1 ? 'PR' : 'PRs'}
    </span>
  )
})
