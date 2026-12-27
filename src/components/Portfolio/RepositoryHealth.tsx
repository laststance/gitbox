'use client'

import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Moon,
  type LucideIcon,
} from 'lucide-react'
import { memo } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { readHealth, type Health } from '@/lib/portfolio/health'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

/**
 * The mark of each state. The shapes differ, so nobody has to tell colors
 * apart, and only the state that asks for something has a color.
 */
const HEALTH_MARKS: Record<Health, { Icon: LucideIcon; className: string }> = {
  Clear: { Icon: CircleCheck, className: 'text-muted-foreground' },
  Review: { Icon: CircleAlert, className: 'text-warning' },
  Sleeping: { Icon: Moon, className: 'text-muted-foreground' },
  Unknown: { Icon: CircleDashed, className: 'text-muted-foreground' },
}

/**
 * The state of a repository: a mark and a word.
 *
 * While the counts or CI are on their way, a state that depends on them is not
 * guessed: a placeholder stands there. Rendered by {@link RepositoryRow},
 * {@link FocusCard}, {@link CompareTable} and {@link RepositoryDetailsPanel},
 * which also lists the reasons.
 *
 * @example
 * <RepositoryHealth repository={repository} /> // ⚠ Review
 */
export const RepositoryHealth = memo(function RepositoryHealth({
  repository,
}: {
  repository: PortfolioRepository
}) {
  const health = readHealth(repository)
  const isLoading = [repository.openWork, repository.defaultBranch].some(
    ({ status }) => status === 'loading',
  )
  if (health === 'Unknown' && isLoading) {
    return <Skeleton className="h-4 w-16" />
  }

  const { Icon, className } = HEALTH_MARKS[health]
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className={cn('size-4 shrink-0', className)} aria-hidden />
      <span className="sr-only">Health: </span>
      {health}
    </span>
  )
})
