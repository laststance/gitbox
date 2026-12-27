/**
 * V1 Plan Dialog
 *
 * The owner reads, writes or edits the v1 plan of a repository: its v1
 * definition, its steps, the proof link and its state (Draft, Approved or v1
 * done). A card opens it with "Add v1 Plan" or "Edit v1 Plan". One Save stores
 * the text and the state.
 *
 * What the owner typed is not lost by accident: while an input or the state
 * differs from what the dialog opened with, Escape and a press outside leave
 * it open. Escape also ends the conversion of an input method, and a second
 * press of it would close the dialog. Cancel and Close always close it.
 */

'use client'

import { memo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { useCardDialogFocusReturn } from '@/hooks/board/useCardDialogFocusReturn'
import {
  useV1PlanForm,
  type V1PlanSaveOutcome,
} from '@/hooks/board/useV1PlanForm'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import { OUTCOME_UNKNOWN_TEXT_CLASS } from '@/lib/constants/outcome-unknown'
import { COARSE_HIT_TARGET_CLASS } from '@/lib/constants/touch-target'
import type { V1Plan, V1PlanEdit, V1StateChoice } from '@/lib/models/domain'
import type { RepoCardId } from '@/lib/types/brands'
import { cn } from '@/lib/utils'
import { pendingButtonLabel } from '@/lib/utils/pending-button-label'
import { reloadPage } from '@/lib/utils/reload-page'
import { toV1StateChoice } from '@/lib/utils/to-v1-state-choice'
import {
  V1_DEFINITION_MAX_LENGTH,
  V1_STATE_CHOICES,
} from '@/lib/validations/project-info'

/** Ids of the inputs; their labels, hints and messages point to them. */
const DEFINITION_ID = 'v1-plan-definition'
const DEFINITION_HINT_ID = `${DEFINITION_ID}-hint`
const DEFINITION_COUNTER_ID = `${DEFINITION_ID}-counter`
const DEFINITION_ERROR_ID = `${DEFINITION_ID}-error`
const STEPS_HINT_ID = 'v1-plan-steps-hint'
const PROOF_ID = 'v1-plan-proof'
const PROOF_HINT_ID = `${PROOF_ID}-hint`
const PROOF_ERROR_ID = `${PROOF_ID}-error`
const STATE_LABEL_ID = 'v1-plan-state-label'
const STATE_HINT_ID = 'v1-plan-state-hint'
const UNCONFIRMED_ID = 'v1-plan-unconfirmed'

/**
 * For each state: the name of its radio button, what Save does with it, and
 * how the news names a plan that is in it.
 */
const V1_STATE_COPY: Record<
  V1StateChoice,
  { label: string; hint: string; nameInNews: string }
> = {
  draft: {
    label: 'Draft',
    hint: 'You approve it before an agent works on it. An agent may rewrite it.',
    nameInNews: 'a draft',
  },
  approved: {
    label: 'Approved',
    hint: 'Save approves the text above. An agent may work on its steps.',
    nameInNews: 'approved',
  },
  done: {
    label: 'v1 done',
    hint: 'Every step counts as done.',
    nameInNews: 'marked v1 done',
  },
}

/** A counter turns to the warning color at this share of the limit. */
const DEFINITION_NEAR_LIMIT = Math.floor(V1_DEFINITION_MAX_LENGTH * 0.9)

/** Keeps password managers and the browser's memory out of the inputs. */
const NO_AUTOFILL_PROPS = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-form-type': 'other',
} as const

interface V1PlanDialogProps {
  /** Card the dialog was opened from; it takes the focus on close */
  cardId: RepoCardId
  /**
   * `owner/name`. Read when the dialog opens and kept: a fetch can take the
   * card off the board while the dialog is open
   */
  repository: string
  /** `false` once a fetch took the card off the board: Save may be refused */
  isCardOnBoard: boolean
  /** The plan of the card as the board has it now, `null` without one */
  plan: V1Plan | null
  /** A save is on its way: every control waits, and the dialog stays open */
  isPending: boolean
  /** Saves the text and the state, and resolves what became of the save */
  onSave: (edit: V1PlanEdit) => Promise<V1PlanSaveOutcome>
  onClose: () => void
}

/**
 * Dialog that writes or edits one v1 plan.
 *
 * It has no `open` prop. {@link KanbanBoard} renders it while a plan is being
 * written and removes it afterwards, so each opening starts from the plan the
 * card has then.
 *
 * @example
 * {cardId && (
 *   <V1PlanDialog
 *     cardId={cardId}
 *     repository="laststance/gitbox"
 *     isCardOnBoard
 *     plan={v1Plans[cardId] ?? null}
 *     isPending={pendingV1PlanCardIds.has(cardId)}
 *     onSave={(edit) => saveV1PlanEdit(cardId, edit)}
 *     onClose={() => setCardId(null)}
 *   />
 * )}
 */
export const V1PlanDialog = memo(function V1PlanDialog({
  cardId,
  repository: repositoryAtOpening,
  isCardOnBoard,
  plan,
  isPending,
  onSave,
  onClose,
}: V1PlanDialogProps) {
  const [repository] = useState(repositoryAtOpening)
  const {
    openedPlan,
    fields,
    errors,
    hasUnsavedChanges,
    hasPlanChanged,
    isSentSaveStored,
    editDefinition,
    editStep,
    editProofUrl,
    chooseState,
    readEdit,
    sendEdit,
  } = useV1PlanForm(plan)
  const { rememberCardMayLeave, handleCloseAutoFocus } =
    useCardDialogFocusReturn(cardId)
  const formRef = useRef<HTMLFormElement>(null)
  const reloadButtonRef = useRef<HTMLButtonElement>(null)
  // The last save got no answer in time: nobody knows whether it is stored
  const [isUnconfirmed, setIsUnconfirmed] = useState(false)

  /** Stops Escape and a press outside while closing would lose something. */
  const keepOpenOverChanges = (event: Event): void => {
    if (isPending || hasUnsavedChanges) event.preventDefault()
  }

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault()

    const edit = readEdit()
    if (!edit) {
      // The first wrong input in the order of the form
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    // A refused save has the board fetched, which can take the card away
    rememberCardMayLeave()
    setIsUnconfirmed(false)
    const outcome = await sendEdit(edit, onSave)
    // A save that failed leaves the dialog open with the text in it
    if (outcome === 'stored') onClose()
    if (outcome === 'unconfirmed') {
      // A second Save would wait behind the one without an answer. A reload
      // waits for nothing, so its button is the next one. flushSync: it is on
      // the page once this returns
      flushSync(() => setIsUnconfirmed(true))
      reloadButtonRef.current?.focus()
    }
  }

  const definitionLength = fields.definition.length
  // What happened to the card or its plan since the dialog opened
  const news = !isCardOnBoard
    ? [
        'The card left this board while this dialog was open.',
        'Save may be refused. Copy your text before you close the dialog.',
      ]
    : hasPlanChanged
      ? [
          'The v1 plan changed while this dialog was open. Save replaces it.',
          ...describeNewPlan(openedPlan, plan),
        ]
      : isUnconfirmed && isSentSaveStored
        ? [
            hasUnsavedChanges
              ? 'The v1 plan is saved as you sent it. What you changed since is not.'
              : 'The v1 plan is saved now. You can close this dialog.',
          ]
        : []

  return (
    <Dialog
      open
      // Cancel and Close end here too; neither closes while a save runs
      onOpenChange={(isOpen) => !isOpen && !isPending && onClose()}
    >
      <DialogContent
        className="sm:max-w-md"
        isCloseDisabled={isPending}
        onEscapeKeyDown={keepOpenOverChanges}
        onInteractOutside={keepOpenOverChanges}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>
            {openedPlan ? 'Edit v1 Plan' : 'Add v1 Plan'}
          </DialogTitle>
          <DialogDescription>
            The v1 plan of{' '}
            <span className="text-foreground font-medium">{repository}</span>.
            An agent works on it only while it is approved.
          </DialogDescription>
        </DialogHeader>

        {/* On the page from the start, so a screen reader hears it change.
            sr-only while it is empty: it takes no room in the dialog */}
        <div
          role="status"
          className={news.length > 0 ? 'text-warning text-sm' : 'sr-only'}
        >
          {news.map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor={DEFINITION_ID}>v1 definition</Label>
            <p
              id={DEFINITION_HINT_ID}
              className="text-muted-foreground text-xs"
            >
              What a user can do when the repository is v1, in one sentence.
            </p>
            {/* No maxLength: it would cut a pasted text without a word */}
            <Textarea
              id={DEFINITION_ID}
              value={fields.definition}
              onChange={(event) => editDefinition(event.target.value)}
              disabled={isPending}
              rows={3}
              aria-invalid={Boolean(errors.definition)}
              aria-describedby={toDescribedBy(
                DEFINITION_HINT_ID,
                DEFINITION_COUNTER_ID,
                errors.definition && DEFINITION_ERROR_ID,
              )}
              {...NO_AUTOFILL_PROPS}
            />
            <p
              id={DEFINITION_COUNTER_ID}
              className={cn(
                'text-right text-xs',
                definitionLength > V1_DEFINITION_MAX_LENGTH
                  ? 'text-destructive font-medium'
                  : definitionLength >= DEFINITION_NEAR_LIMIT
                    ? NEAR_LIMIT_COUNTER_TEXT_CLASS
                    : 'text-muted-foreground',
              )}
            >
              {definitionLength}/{V1_DEFINITION_MAX_LENGTH}
            </p>
            <FormError id={DEFINITION_ERROR_ID} message={errors.definition} />
          </div>

          {/* min-w-0: a fieldset is otherwise as wide as its longest word */}
          <fieldset className="min-w-0 space-y-2">
            {/* Not "Steps left": an edited plan lists its done steps too */}
            <legend className="text-sm leading-none font-medium">Steps</legend>
            <p id={STEPS_HINT_ID} className="text-muted-foreground text-xs">
              What is left until v1, three at most. Each names a command that
              passes or a file that exists.
            </p>
            {fields.steps.map((text, inputIndex) => {
              const stepNumber = inputIndex + 1
              const inputId = `v1-plan-step-${stepNumber}`
              const errorId = `${inputId}-error`
              const message = errors.steps[inputIndex]
              return (
                <div key={inputId} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Label
                      htmlFor={inputId}
                      // A width of its own: the digits differ, the inputs line up
                      className="text-muted-foreground w-11 shrink-0 text-xs whitespace-nowrap"
                    >
                      Step {stepNumber}
                    </Label>
                    <Input
                      id={inputId}
                      value={text}
                      onChange={(event) =>
                        editStep(inputIndex, event.target.value)
                      }
                      disabled={isPending}
                      aria-invalid={Boolean(message)}
                      aria-describedby={toDescribedBy(
                        STEPS_HINT_ID,
                        message && errorId,
                      )}
                      {...NO_AUTOFILL_PROPS}
                    />
                  </div>
                  <FormError id={errorId} message={message} />
                </div>
              )
            })}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor={PROOF_ID}>Proof link</Label>
            <p id={PROOF_HINT_ID} className="text-muted-foreground text-xs">
              The CI run of the default branch. Needed when no step is left.
            </p>
            <Input
              id={PROOF_ID}
              type="url"
              value={fields.proofUrl}
              onChange={(event) => editProofUrl(event.target.value)}
              disabled={isPending}
              aria-invalid={Boolean(errors.proofUrl)}
              aria-describedby={toDescribedBy(
                PROOF_HINT_ID,
                errors.proofUrl && PROOF_ERROR_ID,
              )}
              {...NO_AUTOFILL_PROPS}
            />
            <FormError id={PROOF_ERROR_ID} message={errors.proofUrl} />
          </div>

          {/* Last: it says what Save does with everything above */}
          <div className="space-y-2">
            <p id={STATE_LABEL_ID} className="text-sm leading-none font-medium">
              State
            </p>
            <RadioGroup
              aria-labelledby={STATE_LABEL_ID}
              aria-describedby={STATE_HINT_ID}
              value={fields.state}
              onValueChange={chooseState}
              disabled={isPending}
              className="flex flex-wrap gap-x-5 gap-y-1"
            >
              {V1_STATE_CHOICES.map((choice) => (
                // The label makes the whole row the target of a press, 44px
                // high for a finger
                <label
                  key={choice}
                  className="flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11"
                >
                  <RadioGroupItem value={choice} />
                  {V1_STATE_COPY[choice].label}
                </label>
              ))}
            </RadioGroup>
            {/* Live: it changes while the focus is on a radio button */}
            <p
              id={STATE_HINT_ID}
              aria-live="polite"
              className="text-muted-foreground text-xs"
            >
              {V1_STATE_COPY[fields.state].hint}
            </p>
          </div>

          {isUnconfirmed && !isSentSaveStored && (
            <div className="space-y-2">
              <p
                id={UNCONFIRMED_ID}
                role="alert"
                className={cn(OUTCOME_UNKNOWN_TEXT_CLASS, 'text-sm')}
              >
                Could not confirm that the v1 plan was saved. Reload the page to
                see what was saved. Copy your text first: a reload clears it.
              </p>
              <Button
                ref={reloadButtonRef}
                type="button"
                variant="outline"
                size="sm"
                className={COARSE_HIT_TARGET_CLASS}
                aria-describedby={UNCONFIRMED_ID}
                onClick={reloadPage}
              >
                Reload page
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {pendingButtonLabel(isPending, 'Save', 'Saving…')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
})

/** The ids of the texts that are read with an input; a missing one is left out. */
function toDescribedBy(...ids: (string | false | undefined)[]): string {
  return ids.filter(Boolean).join(' ')
}

/**
 * What is new about a plan that changed while the dialog was open, so the
 * owner knows what Save replaces. The dialog shows the text and the state it
 * opened with, which say nothing of an agent's rewrite, an approval or a done
 * date.
 *
 * @param openedPlan - The plan the dialog opened with, `null` without one.
 * @param plan - The plan the card has now, `null` when it was cleared.
 * @returns One sentence for each part that differs.
 * @example
 * describeNewPlan(draft, { ...draft, approvedAt: '2026-12-26T09:00:00+00:00' })
 * // => ['It is approved now. Save sets the state chosen below.']
 */
function describeNewPlan(
  openedPlan: V1Plan | null,
  plan: V1Plan | null,
): string[] {
  if (!plan) return ['It was cleared.']

  const sentences: string[] = []
  if (plan.definition !== openedPlan?.definition) {
    sentences.push(`Its v1 definition now says: “${plan.definition}”`)
  }
  const steps = listSteps(plan)
  if (steps !== listSteps(openedPlan)) {
    sentences.push(steps ? `Its steps now: ${steps}` : 'It has no steps now.')
  }
  if (plan.proofUrl !== (openedPlan?.proofUrl ?? null)) {
    sentences.push('Its proof link is another one now.')
  }
  const state = toV1StateChoice(plan)
  if (state !== toV1StateChoice(openedPlan)) {
    sentences.push(
      `It is ${V1_STATE_COPY[state].nameInNews} now. Save sets the state chosen below.`,
    )
  }
  return sentences
}

/** The steps of a plan in one line, `''` without any. */
function listSteps(plan: V1Plan | null): string {
  return (plan?.steps ?? [])
    .map(({ text, done }) => `“${text}”${done ? ' (done)' : ''}`)
    .join(', ')
}
