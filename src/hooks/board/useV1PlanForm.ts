/**
 * useV1PlanForm Hook
 *
 * What the v1 plan dialog holds while it is open: the text in its inputs, what
 * is wrong with it, and the plan it opened with. The dialog opens on a plan,
 * and an agent may write another one before the owner presses Save, so both
 * are kept apart.
 */

import { useState } from 'react'
import { flushSync } from 'react-dom'

import type { V1Draft, V1Plan } from '@/lib/models/domain'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'
import { isSameV1Text } from '@/lib/utils/is-same-v1-text'
import { V1_STEPS_MAX, v1DraftSchema } from '@/lib/validations/project-info'

/** The inputs of the dialog, as typed. */
export interface V1PlanFields {
  definition: string
  /** The step inputs from top to bottom, {@link V1_STEPS_MAX} of them. */
  steps: string[]
  proofUrl: string
}

/** What is wrong, under the input it is about. */
export interface V1PlanFieldErrors {
  definition?: string
  /** By the position of the step input. */
  steps: (string | undefined)[]
  proofUrl?: string
}

const NO_ERRORS: V1PlanFieldErrors = { steps: [] }

interface UseV1PlanFormReturn {
  /** The plan the dialog opened with; the inputs started from it. */
  openedPlan: V1Plan | null
  fields: V1PlanFields
  /**
   * What the last Save found wrong and still is. A message goes when its input
   * is right again, and none comes before the next Save.
   */
  errors: V1PlanFieldErrors
  /** The inputs differ from what the dialog opened with. */
  hasUnsavedText: boolean
  /**
   * The plan on the card is another one than the dialog opened with, and not
   * the draft this dialog sent. That one can arrive while the dialog is still
   * open: a save without an answer in time may be stored all the same.
   */
  hasPlanChanged: boolean
  editDefinition: (definition: string) => void
  editStep: (inputIndex: number, text: string) => void
  editProofUrl: (proofUrl: string) => void
  /**
   * The draft in the inputs, or `null` with the messages already on screen,
   * so the caller can move the focus to the first wrong input.
   */
  readDraft: () => V1Draft | null
  /** Sends a draft through `save` and answers what `save` answered. */
  sendDraft: (
    draft: V1Draft,
    save: (draft: V1Draft) => Promise<boolean>,
  ) => Promise<boolean>
}

/**
 * Holds the form of one opening of the v1 plan dialog. Called by
 * {@link V1PlanDialog}.
 *
 * @param plan - The plan of the card as the board has it now. The first value
 *   fills the inputs; a later one only raises `hasPlanChanged`.
 * @returns See {@link UseV1PlanFormReturn}.
 * @example
 * const { fields, editDefinition, readDraft, sendDraft } = useV1PlanForm(plan)
 * const draft = readDraft()
 * if (draft && (await sendDraft(draft, onSave))) onClose()
 */
export function useV1PlanForm(plan: V1Plan | null): UseV1PlanFormReturn {
  const [openedPlan] = useState(plan)
  const [fields, setFields] = useState(() => toV1PlanFields(plan))
  const [errorsAtSave, setErrorsAtSave] = useState(NO_ERRORS)
  const [sentDraft, setSentDraft] = useState<V1Draft | null>(null)

  const editDefinition = (definition: string): void => {
    setFields((previous) => ({ ...previous, definition }))
  }

  const editStep = (inputIndex: number, text: string): void => {
    setFields((previous) => ({
      ...previous,
      steps: previous.steps.map((step, index) =>
        index === inputIndex ? text : step,
      ),
    }))
  }

  const editProofUrl = (proofUrl: string): void => {
    setFields((previous) => ({ ...previous, proofUrl }))
  }

  const readDraft = (): V1Draft | null => {
    const checked = checkV1PlanFields(fields)
    // flushSync: the inputs are marked invalid once this returns
    flushSync(() =>
      setErrorsAtSave('errors' in checked ? checked.errors : NO_ERRORS),
    )
    return 'draft' in checked ? checked.draft : null
  }

  const sendDraft = async (
    draft: V1Draft,
    save: (draft: V1Draft) => Promise<boolean>,
  ): Promise<boolean> => {
    setSentDraft(draft)
    return save(draft)
  }

  const isOwnDraft =
    plan !== null &&
    sentDraft !== null &&
    plan.approvedAt === null &&
    isSameV1Text(plan, sentDraft)

  return {
    openedPlan,
    fields,
    errors: keepStandingErrors(errorsAtSave, fields),
    hasUnsavedText: !isSameFields(fields, toV1PlanFields(openedPlan)),
    hasPlanChanged: !isOwnDraft && !isSameV1Plan(openedPlan, plan),
    editDefinition,
    editStep,
    editProofUrl,
    readDraft,
    sendDraft,
  }
}

/** The inputs as they stand when the dialog opens on a plan, or on none. */
function toV1PlanFields(plan: V1Plan | null): V1PlanFields {
  return {
    definition: plan?.definition ?? '',
    steps: Array.from(
      { length: V1_STEPS_MAX },
      (_, index) => plan?.steps[index]?.text ?? '',
    ),
    proofUrl: plan?.proofUrl ?? '',
  }
}

/** Whether two sets of inputs hold the same characters. */
function isSameFields(first: V1PlanFields, second: V1PlanFields): boolean {
  return (
    first.definition === second.definition &&
    first.proofUrl === second.proofUrl &&
    first.steps.every((step, index) => step === second.steps[index])
  )
}

/**
 * Checks the inputs with the schema the server uses. Empty step inputs are no
 * steps and an empty proof input is no link.
 *
 * @param fields - The inputs as typed.
 * @returns
 * - `{ draft }`: trimmed, ready to send
 * - `{ errors }`: one message under each wrong input
 * @example
 * checkV1PlanFields({ definition: 'A user can sign in.', steps: ['', 'README.md exists', ''], proofUrl: '' })
 * // => { draft: { definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null } }
 */
function checkV1PlanFields(
  fields: V1PlanFields,
): { draft: V1Draft } | { errors: V1PlanFieldErrors } {
  // Each step keeps the position of its input, so its message stands there
  const filledSteps = fields.steps
    .map((text, inputIndex) => ({ text: text.trim(), inputIndex }))
    .filter(({ text }) => text !== '')
  const parsed = v1DraftSchema.safeParse({
    definition: fields.definition,
    steps: filledSteps.map(({ text }) => text),
    proofUrl: fields.proofUrl.trim() === '' ? null : fields.proofUrl,
  })
  if (parsed.success) return { draft: parsed.data }

  const errors: V1PlanFieldErrors = { steps: [] }
  for (const { path, message } of parsed.error.issues) {
    const [field, position] = path
    if (field === 'definition') {
      errors.definition ??= message
    } else if (field === 'proofUrl') {
      errors.proofUrl ??= message
    } else {
      // A message about the list (two steps share a text) names no step: it
      // goes under the first input that repeats an earlier one
      const wrongStep =
        typeof position === 'number'
          ? filledSteps[position]
          : filledSteps.find(
              ({ text }, index) =>
                filledSteps.findIndex((other) => other.text === text) < index,
            )
      if (wrongStep) errors.steps[wrongStep.inputIndex] ??= message
    }
  }
  return { errors }
}

/**
 * The messages of the last Save that are still true of the inputs. Another
 * input can settle one: a changed step ends a repeat, and any step ends the
 * need for a proof link.
 */
function keepStandingErrors(
  errorsAtSave: V1PlanFieldErrors,
  fields: V1PlanFields,
): V1PlanFieldErrors {
  // Before the first failed Save there is nothing to keep
  if (errorsAtSave === NO_ERRORS) return NO_ERRORS
  const checked = checkV1PlanFields(fields)
  if ('draft' in checked) return NO_ERRORS
  const { errors } = checked
  const ifStanding = (
    messageAtSave: string | undefined,
    message: string | undefined,
  ): string | undefined => (message === messageAtSave ? message : undefined)

  return {
    definition: ifStanding(errorsAtSave.definition, errors.definition),
    steps: errorsAtSave.steps.map((messageAtSave, inputIndex) =>
      ifStanding(messageAtSave, errors.steps[inputIndex]),
    ),
    proofUrl: ifStanding(errorsAtSave.proofUrl, errors.proofUrl),
  }
}
