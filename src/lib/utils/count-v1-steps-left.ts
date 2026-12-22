import type { V1Plan } from '@/lib/models/domain'

/**
 * Counts what is left until a repository is v1. Called by {@link readV1State}
 * and by the MCP tools that tell an agent how far a repository is.
 *
 * @param plan - The v1 plan of the repository.
 * @returns The number of steps that are not done, 0 to 3.
 * @example
 * countV1StepsLeft({ ...plan, steps: [{ text: 'a', done: true }, { text: 'b', done: false }] }) // => 1
 */
export const countV1StepsLeft = (plan: V1Plan): number =>
  plan.steps.filter((step) => !step.done).length
