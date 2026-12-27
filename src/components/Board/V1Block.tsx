'use client'

import { Check, ChevronDown, Pencil } from 'lucide-react'
import { memo, useId, useState, type ReactNode } from 'react'

import { LocalDate } from '@/components/LocalDate'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { ICON_TRIGGER_CLASS } from '@/lib/constants/touch-target'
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
  /** Opens the dialog that edits the plan. Left out, there is no button */
  onEdit?: () => void
}

/**
 * What is left until a repository is v1, on its card.
 *
 * - Draft: the plan as it was written, with the button Approve and no tick
 *   boxes. A step done before an edit is struck through
 * - Approved: the steps with tick boxes, and how many are left
 * - Ready: every step ticked, and the button Mark v1 Done
 * - Done: one line with the day and a link to the closing release
 *
 * A plan that is not done has a pencil button, "Edit v1 Plan". A done plan
 * stays one line: it is read and edited through "Edit v1 Plan" of the card's
 * menu.
 *
 * In Compact Mode an approved plan is its title only, `v1 · 2 left`, which is
 * a button there and opens the rest. A draft is always whole: it waits for
 * Approve. CSS decides which of the two is on the page (`compact:`), so the
 * server sends the right one without knowing the setting.
 *
 * Rendered by {@link RepoCard} between the description and the comment, only
 * for a repository that has a plan. The card is draggable: a press on a
 * control never lifts it, because {@link mayStartDrag} knows buttons and links.
 *
 * @example
 * <V1Block repository={card.title} plan={v1Plan} onAction={handleAction} onEdit={openDialog} />
 */
export const V1Block = memo(function V1Block({
  repository,
  plan,
  isPending = false,
  onAction,
  onEdit,
}: V1BlockProps) {
  // Compact Mode only: whether the title has been pressed. Not stored
  const [isOpened, setIsOpened] = useState(false)
  const restId = useId()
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
  const title = `v1 · ${stepsLeft > 0 ? `${stepsLeft} left` : 'Ready to release'}`
  const isShort = !isDraft && !isOpened
  /** Takes a part away while the plan is its title only. */
  const restClass = isShort && 'compact:hidden'

  return (
    <div
      {...groupProps}
      className={cn(
        'text-foreground space-y-2 rounded-md border p-2.5 text-sm',
        !isDraft && 'compact:pt-0',
        isShort && 'compact:w-fit compact:space-y-0 compact:pb-0',
      )}
    >
      {/* A card is 238px wide at the least. The state stays on one line, and
          what does not fit beside it goes under it */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-2">
        {isDraft ? (
          <div className="flex items-center gap-1.5 font-medium">
            v1 <Badge variant="secondary">Draft</Badge>
          </div>
        ) : (
          <>
            <p className="compact:hidden font-medium whitespace-nowrap">
              {title}
            </p>
            {/* The same button in both states, so it keeps the focus. As wide
                as the block while it is short: -mx-2.5 takes its padding */}
            <button
              type="button"
              aria-expanded={isOpened}
              aria-controls={restId}
              className="compact:inline-flex focus-visible:ring-ring -mx-2.5 hidden min-h-8 items-center gap-1 rounded-md px-2.5 font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
              onClick={() => setIsOpened(!isOpened)}
            >
              {title}
              <ChevronDown
                className={cn(
                  'text-muted-foreground size-4 transition-transform motion-reduce:transition-none',
                  isOpened && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
          </>
        )}
        <div className={cn('flex items-center gap-2', restClass)}>
          {plan.proofUrl && <PlanLink href={plan.proofUrl}>Proof</PlanLink>}
          {/* gap-2 keeps the 44px a finger gets off Proof and Approve */}
          {onEdit && (
            <Button
              variant="ghost"
              size="icon"
              className={`hover:bg-accent ${ICON_TRIGGER_CLASS}`}
              aria-label="Edit v1 Plan"
              disabled={isPending}
              onClick={onEdit}
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </Button>
          )}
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

      <div id={restId} className={cn('space-y-2', restClass)}>
        {/* wrap-anywhere here and on the steps: an agent may write one long
          word (a path, a command), which would push the tick box or the
          card's menu out of reach */}
        <p className="wrap-anywhere">{plan.definition}</p>

        {plan.steps.length === 0 ? (
          <p className="text-muted-foreground">No steps left</p>
        ) : isDraft ? (
          <ul className="list-disc space-y-1 pl-4">
            {plan.steps.map((step) => (
              // Done already: a step an edit kept from an approved plan
              <li
                key={step.text}
                className={cn(
                  'wrap-anywhere',
                  step.done && 'text-muted-foreground line-through',
                )}
              >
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
