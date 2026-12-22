import type { V1Plan, V1PlanEdit, V1Step } from '@/lib/models/domain'

/**
 * The steps a save of the v1 plan dialog stores.
 *
 * A step keeps its done flag when the plan already had its text, and every
 * step of a done plan is done, which the table insists on
 * (`projectinfo_v1_done_is_complete`). {@link writeDrawnV1PlanCore} stores
 * them, and {@link useV1PlanForm} asks what its save would have stored, to
 * know that save when a fetch brings it.
 *
 * @param plan - The plan the save replaces, `null` without one.
 * @param edit - What the owner typed and chose.
 * @returns The steps in the order they were typed.
 * @example
 * toSavedV1Steps(
 *   { ...plan, steps: [{ text: 'README.md exists', done: true }] },
 *   { ...edit, steps: ['README.md exists', 'pnpm test passes'], state: 'approved' },
 * ) // => [{ text: 'README.md exists', done: true }, { text: 'pnpm test passes', done: false }]
 */
export function toSavedV1Steps(
  plan: V1Plan | null,
  edit: V1PlanEdit,
): V1Step[] {
  const doneByText = new Map(
    plan?.steps.map((step) => [step.text, step.done]) ?? [],
  )
  return edit.steps.map((text) => ({
    text,
    done: edit.state === 'done' || (doneByText.get(text) ?? false),
  }))
}
