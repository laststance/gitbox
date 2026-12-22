import type { V1Draft, V1Plan } from '@/lib/models/domain'

/**
 * Tells whether a v1 plan says what a {@link V1Draft} says: the definition,
 * the steps in their order and the proof link, character for character. What
 * a draft does not have (done flags, dates, the release link) is not compared.
 *
 * {@link writeDrawnV1PlanCore} asks it before it takes an approval away, and
 * {@link useV1PlanForm} to know its own save when a fetch brings it.
 *
 * @param plan - A plan in any state.
 * @param draft - What was typed, trimmed.
 * @returns `true` when both say the same.
 * @example
 * isSameV1Text({ ...plan, approvedAt: '2026-12-26T09:00:00+00:00' }, draftOfThatPlan) // => true
 * isSameV1Text(plan, { ...draftOfThatPlan, definition: 'Another sentence.' }) // => false
 */
export function isSameV1Text(plan: V1Plan, draft: V1Draft): boolean {
  return (
    plan.definition === draft.definition &&
    plan.proofUrl === draft.proofUrl &&
    plan.steps.length === draft.steps.length &&
    plan.steps.every((step, index) => step.text === draft.steps[index])
  )
}
