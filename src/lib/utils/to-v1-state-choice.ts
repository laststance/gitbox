import { match } from 'ts-pattern'

import type { V1Plan, V1StateChoice } from '@/lib/models/domain'

import { readV1State } from './read-v1-state'

/**
 * Tells which state of the v1 plan dialog a plan is in, so the dialog starts
 * there and a save that chooses it again changes no date.
 *
 * {@link useV1PlanForm}, {@link V1PlanDialog} and
 * {@link writeDrawnV1PlanCore} ask it. It reads {@link readV1State}: a
 * repository without a plan starts as a draft, and a plan that is ready is
 * approved.
 *
 * @param plan - The plan of the repository, `null` when it has none.
 * @returns One {@link V1StateChoice}.
 * @example
 * toV1StateChoice(null) // => 'draft'
 * toV1StateChoice({ ...plan, steps: [], approvedAt: '2026-12-26T09:00:00+00:00' }) // => 'approved'
 */
export function toV1StateChoice(plan: V1Plan | null): V1StateChoice {
  return match(readV1State(plan))
    .with('none', 'draft', (): V1StateChoice => 'draft')
    .with('approved', 'ready', (): V1StateChoice => 'approved')
    .with('done', (): V1StateChoice => 'done')
    .exhaustive()
}
