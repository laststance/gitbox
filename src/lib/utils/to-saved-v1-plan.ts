import { match } from 'ts-pattern'

import type { V1Plan, V1PlanEdit, V1StateChoice } from '@/lib/models/domain'

import { isSameV1Text } from './is-same-v1-text'
import { toV1StateChoice } from './to-v1-state-choice'

/**
 * The plan a save of the v1 plan dialog stores.
 *
 * {@link writeDrawnV1PlanCore} stores it, and {@link useV1PlanForm} asks what
 * its save would have stored, to know that save when a fetch brings it. A step
 * keeps its done flag when the plan already had its text, and every step of a
 * done plan is done, which the table insists on
 * (`projectinfo_v1_done_is_complete`).
 *
 * @param plan - The plan the save replaces, `null` without one.
 * @param edit - What the owner typed and chose.
 * @returns
 * - `plan` itself when nothing was retyped and no other state was chosen
 * - Otherwise the plan to store, with the dates of its state
 * @example
 * toSavedV1Plan(donePlan, { ...textOfThatPlan, state: 'approved' })
 * // => { ...donePlan, approvedAt: '2026-12-28T09:00:00.000Z', doneAt: null, releaseUrl: null }
 */
export function toSavedV1Plan(plan: V1Plan | null, edit: V1PlanEdit): V1Plan {
  if (
    plan &&
    isSameV1Text(plan, edit) &&
    toV1StateChoice(plan) === edit.state
  ) {
    return plan
  }
  const doneByText = new Map(
    plan?.steps.map((step) => [step.text, step.done]) ?? [],
  )
  return {
    definition: edit.definition,
    steps: edit.steps.map((text) => ({
      text,
      done: edit.state === 'done' || (doneByText.get(text) ?? false),
    })),
    proofUrl: edit.proofUrl,
    ...stampState(plan, edit.state),
  }
}

/**
 * The dates and the release link of a plan saved into a state.
 *
 * `approved` is a new approval every time, for a new text and for a reopened
 * plan: an agent names the approval it read, so one that read the plan from
 * before is refused, and a late repeat of `mark_v1_done` cannot close it
 * again. A plan that stays done keeps its dates and its release.
 */
function stampState(
  plan: V1Plan | null,
  state: V1StateChoice,
): Pick<V1Plan, 'approvedAt' | 'doneAt' | 'releaseUrl'> {
  const now = new Date().toISOString()
  return match(state)
    .with('draft', () => ({ approvedAt: null, doneAt: null, releaseUrl: null }))
    .with('approved', () => ({
      approvedAt: now,
      doneAt: null,
      releaseUrl: null,
    }))
    .with('done', () => ({
      approvedAt: plan?.approvedAt ?? now,
      doneAt: plan?.doneAt ?? now,
      releaseUrl: plan?.releaseUrl ?? null,
    }))
    .exhaustive()
}
