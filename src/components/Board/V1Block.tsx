'use client'

import { Check } from 'lucide-react'
import { memo, type ReactNode } from 'react'

import { LocalDate } from '@/components/LocalDate'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
import { cn } from '@/lib/utils'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { readV1State } from '@/lib/utils/read-v1-state'

interface V1BlockProps {
  /** `owner/name`, so a screen reader hears whose plan the controls belong to */
  repository: string
  /** The plan as the board has it */
  plan: V1Plan
  /** A change of the plan is on its way: every control waits for the answer */
  isPending?: boolean
  /** Called with what was pressed */
  onAction: (action: V1PlanAction) => void
}

/**
 * What is left until a repository is v1, on its card.
 *
 * - Draft: the plan an agent wrote, with the button Approve and no tick boxes
 * - Approved: the steps with tick boxes, and how many are left
 * - Ready: every step ticked, and the button Mark v1 Done
 * - Done: one line with the day and a link to the closing release
 *
 * Rendered by {@link RepoCard} between the description and the comment, only
 * for a repository that has a plan. The card is draggable: a press on a
 * control never lifts it, because {@link mayStartDrag} knows buttons and links.
 *
 * @example
 * <V1Block repository={card.title} plan={v1Plan} onAction={handleAction} />
 */
export const V1Block = memo(function V1Block({
  repository,
  plan,
  isPending = false,
  onAction,
}: V1BlockProps) {
  const state = readV1State(plan)
  const groupProps = {
    role: 'group',
    'aria-label': `v1 plan of ${repository}`,
    'aria-busy': isPending,
    'data-testid': 'v1-block',
  }

  if (state === 'done') {
    return (
      <div
        {...groupProps}
        // text-xs: with the link it is one line on the narrowest card
        className="text-foreground flex flex-wrap items-center gap-x-1.5 text-xs"
      >
        <p className="flex items-center gap-0.5 font-medium">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            v1 done ·{' '}
            {plan.doneAt && (
              <LocalDate isoDate={plan.doneAt} dateStyle="medium" />
            )}
          </span>
        </p>
        {plan.releaseUrl && <PlanLink href={plan.releaseUrl}>Release</PlanLink>}
      </div>
    )
  }

  const isDraft = state === 'draft'
  const stepsLeft = countV1StepsLeft(plan)

  return (
    <div
      {...groupProps}
      // Dashed until the owner approves: nobody works on it yet
      className={cn(
        'text-foreground space-y-2 rounded-md border p-2.5 text-sm',
        isDraft && 'border-dashed',
      )}
    >
      {/* A card is 238px wide at the least. The state stays on one line, and
          what does not fit beside it goes under it */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-2">
        <p className="font-medium whitespace-nowrap">
          v1 ·{' '}
          {isDraft
            ? 'Draft'
            : stepsLeft > 0
              ? `${stepsLeft} left`
              : 'Ready to release'}
        </p>
        <div className="flex items-center gap-2">
          {plan.proofUrl && <PlanLink href={plan.proofUrl}>Proof</PlanLink>}
          {isDraft && (
            <Button
              variant="outline"
              size="sm"
              className="px-2"
              disabled={isPending}
              onClick={() => onAction({ type: 'approve' })}
            >
              Approve
            </Button>
          )}
        </div>
      </div>

      {/* wrap-anywhere here and on the steps: an agent may write one long
          word (a path, a command), which would push the tick box or the
          card's menu out of reach */}
      <p className="wrap-anywhere">{plan.definition}</p>

      {plan.steps.length === 0 ? (
        <p className="text-muted-foreground">No steps left</p>
      ) : isDraft ? (
        <ul className="list-disc space-y-1 pl-4">
          {plan.steps.map((step) => (
            <li key={step.text} className="wrap-anywhere">
              {step.text}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-1">
          {plan.steps.map((step) => (
            <li key={step.text}>
              {/* The label makes the whole row the target of a press. The
                  tick box drops its own enlarged one: 44px high, it would
                  reach over the boxes above and below and tick those. */}
              <label className="flex min-h-6 items-start gap-2">
                <Checkbox
                  className="mt-0.5 after:hidden"
                  checked={step.done}
                  disabled={isPending}
                  onCheckedChange={(checked) =>
                    onAction({
                      type: 'checkStep',
                      step: step.text,
                      done: checked === true,
                    })
                  }
                />
                <span
                  className={cn(
                    'wrap-anywhere',
                    step.done && 'text-muted-foreground line-through',
                  )}
                >
                  {step.text}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {state === 'ready' && (
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => onAction({ type: 'markDone' })}
        >
          Mark v1 Done
        </Button>
      )}
    </div>
  )
})

/** The proof or the closing release, opened beside the board. */
const PlanLink = memo(function PlanLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`${LINK_TEXT_CLASS} focus-visible:ring-ring rounded-sm underline underline-offset-4 focus-visible:ring-1 focus-visible:outline-none`}
    >
      {children}
    </a>
  )
})
