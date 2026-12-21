import type { V1Plan } from '@/lib/models/domain'

/**
 * Tells whether two v1 plans say the same: the texts, the done flags, the
 * links and the dates, character for character. The order of the steps
 * counts, and the dates are compared as the strings the server sent.
 *
 * {@link changeV1Plan} asks it before a write, so a plan that would be stored
 * as it is already is not written again.
 *
 * @param first - One plan, `null` for a repository without one.
 * @param second - The other plan.
 * @returns `true` when both say the same, or neither exists.
 * @example
 * isSameV1Plan(plan, { ...plan }) // => true
 * isSameV1Plan(plan, { ...plan, definition: 'Another sentence.' }) // => false
 * isSameV1Plan(plan, null) // => false
 */
export function isSameV1Plan(
  first: V1Plan | null,
  second: V1Plan | null,
): boolean {
  if (!first || !second) return first === second
  return (
    first.definition === second.definition &&
    first.proofUrl === second.proofUrl &&
    first.releaseUrl === second.releaseUrl &&
    first.approvedAt === second.approvedAt &&
    first.doneAt === second.doneAt &&
    first.steps.length === second.steps.length &&
    first.steps.every((step, index) => {
      const other = second.steps[index]
      return step.text === other?.text && step.done === other.done
    })
  )
}
