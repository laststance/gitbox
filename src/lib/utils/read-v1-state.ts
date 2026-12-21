import type { V1Plan } from '@/lib/models/domain'

import { countV1StepsLeft } from './count-v1-steps-left'

/**
 * How far a repository is on the way to v1.
 *
 * - `none`: it has no v1 plan
 * - `draft`: an agent wrote a plan and the owner has not approved it
 * - `approved`: at least one step is left
 * - `ready`: approved and nothing is left, so it can be released
 * - `done`: marked v1 done
 */
export type V1State = 'none' | 'draft' | 'approved' | 'ready' | 'done'

/**
 * Tells how far a repository is on the way to v1. The rules of every change,
 * the MCP tools and the queue all ask this one function, so they cannot
 * disagree about who may change a plan and when.
 *
 * @param plan - The plan of the repository, `null` when it has none.
 * @returns One {@link V1State}.
 * @example
 * readV1State(null) // => 'none'
 * readV1State({ ...plan, approvedAt: null }) // => 'draft'
 * readV1State({ ...plan, steps: [], approvedAt: '2026-12-26T09:00:00+00:00' }) // => 'ready'
 */
export function readV1State(plan: V1Plan | null): V1State {
  if (!plan) return 'none'
  if (plan.approvedAt === null) return 'draft'
  if (plan.doneAt !== null) return 'done'
  return countV1StepsLeft(plan) > 0 ? 'approved' : 'ready'
}
