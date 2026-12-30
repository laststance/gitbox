'use client'

import {
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  Clock,
  type LucideIcon,
} from 'lucide-react'
import { memo } from 'react'

import { describeCi } from '@/lib/portfolio/health'
import type { Ci } from '@/lib/portfolio/model'
import { isBuildRed, type VigilFacts } from '@/lib/portfolio/vigil'
import { cn } from '@/lib/utils'

/** One mark for each state. The shape tells them apart, not the color. */
const MARK_BY_CI: Record<Ci, LucideIcon> = {
  failing: CircleX,
  pending: Clock,
  passing: CircleCheck,
  none: CircleDashed,
  unavailable: CircleHelp,
}

/**
 * What CI says about a repository, as a mark. Red also for a workflow that
 * failed on a schedule or by hand, which {@link CiText} does not know of.
 *
 * Rendered by {@link VigilRow}.
 *
 * @example
 * <CiMark facts={facts} />
 */
export const CiMark = memo(function CiMark({ facts }: { facts: VigilFacts }) {
  const ci = readCi(facts)
  const Mark = MARK_BY_CI[ci]

  return (
    <Mark
      role="img"
      aria-label={describeCi(ci)}
      className={cn(
        'size-4 shrink-0',
        ci === 'failing' ? 'text-destructive' : 'text-muted-foreground',
      )}
    />
  )
})

function readCi(facts: VigilFacts): Ci {
  if (isBuildRed(facts)) return 'failing'
  return facts.checks.status === 'known' ? facts.checks.ci : 'unavailable'
}
