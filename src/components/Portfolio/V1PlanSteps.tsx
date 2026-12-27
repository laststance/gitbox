import { Check, Circle } from 'lucide-react'
import { memo } from 'react'

import type { V1Plan } from '@/lib/models/domain'
import { cn } from '@/lib/utils'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { readV1State } from '@/lib/utils/read-v1-state'

/**
 * The steps of a v1 plan to read. They are ticked on the card of the board.
 *
 * Rendered by {@link RepositoryDetailsPanel} and {@link CockpitCard}.
 *
 * @example
 * <V1PlanSteps steps={[{ text: 'README.md exists', done: true }]} />
 */
export const V1PlanSteps = memo(function V1PlanSteps({
  steps,
}: {
  steps: V1Plan['steps']
}) {
  if (steps.length === 0) return null
  return (
    <ul className="space-y-1 text-sm">
      {steps.map(({ text, done }) => {
        const StepIcon = done ? Check : Circle
        return (
          <li key={text} className="flex items-start gap-2">
            <StepIcon
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
              aria-hidden
            />
            <span
              className={cn(
                'min-w-0 wrap-anywhere',
                done && 'text-muted-foreground',
              )}
            >
              {done && <span className="sr-only">Done: </span>}
              {text}
            </span>
          </li>
        )
      })}
    </ul>
  )
})

/**
 * The words the card uses for the state of its plan ({@link V1Block}).
 *
 * Called by {@link RepositoryDetailsPanel} and {@link CockpitCard}.
 *
 * @param plan - The plan.
 * @returns What stands behind `v1 · `.
 * @example
 * describeV1Plan(approvedPlanWithTwoOpenSteps) // => '2 left'
 */
export function describeV1Plan(plan: V1Plan): string {
  switch (readV1State(plan)) {
    case 'draft':
      return 'Draft'
    case 'ready':
      return 'Ready to release'
    case 'done':
      return 'Done'
    default:
      return `${countV1StepsLeft(plan)} left`
  }
}
