'use client'

import { CircleX } from 'lucide-react'
import { memo } from 'react'

import { Badge } from '@/components/ui/badge'
import { describeCi } from '@/lib/portfolio/health'
import type { DefaultBranch } from '@/lib/portfolio/model'

/**
 * "CI failing", when it is. Nothing for any other state: a list says what asks
 * for something, and {@link CiText} has the others in the details.
 *
 * Rendered by {@link RepositoryRow}, {@link FocusCard} and
 * {@link CockpitCard}.
 *
 * @example
 * <CiFailingBadge defaultBranch={repository.defaultBranch} />
 */
export const CiFailingBadge = memo(function CiFailingBadge({
  defaultBranch,
}: {
  defaultBranch: DefaultBranch
}) {
  if (defaultBranch.status !== 'known' || defaultBranch.ci !== 'failing') {
    return null
  }

  return (
    <Badge
      variant="outline"
      // The label keeps the text color: red on its own tint is too weak
      className="border-destructive/40 bg-destructive/10 gap-1 py-0 pr-2 pl-1.5 align-middle font-medium whitespace-nowrap"
    >
      <CircleX className="text-destructive size-3.5 shrink-0" aria-hidden />
      {describeCi('failing')}
    </Badge>
  )
})
