import type { V1Plan } from '@/lib/models/domain'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { readV1State } from '@/lib/utils/read-v1-state'

/**
 * The v1 plan of a repository as an agent reads it: the plan with its state
 * and the number of steps left, so the agent does not derive either itself.
 *
 * Answered as `v1` by `get_project_info` and by every tool that changes a
 * plan, and in the hints of a refusal.
 *
 * @param plan - The stored plan, `null` when the repository has none.
 * @returns The plan with `state` and `stepsLeft`, or `null`.
 * @example
 * describeV1Plan(plan) // => { definition: 'A user can sign in.', ..., state: 'draft', stepsLeft: 2 }
 * describeV1Plan(null) // => null
 */
export function describeV1Plan(plan: V1Plan | null) {
  if (!plan) return null
  return {
    ...plan,
    state: readV1State(plan),
    stepsLeft: countV1StepsLeft(plan),
  }
}
