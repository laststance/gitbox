/**
 * useV1PlanForm Hook
 *
 * What the v1 plan dialog holds while it is open: the text in its inputs and
 * the chosen state, what is wrong with the text, and the plan it opened with.
 * The dialog opens on a plan, and an agent may write another one before the
 * owner presses Save, so both are kept apart.
 */

import { useState } from 'react'
import { flushSync } from 'react-dom'

import type { V1Plan, V1PlanEdit, V1StateChoice } from '@/lib/models/domain'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'
import { toSavedV1Plan } from '@/lib/utils/to-saved-v1-plan'
import { toV1StateChoice } from '@/lib/utils/to-v1-state-choice'
import {
  V1_STATE_CHOICES,
  V1_STEPS_MAX,
  v1PlanEditSchema,
} from '@/lib/validations/project-info'

/** The inputs of the dialog, as typed and chosen. */
export interface V1PlanFields {
  definition: string
  /** The step inputs from top to bottom, {@link V1_STEPS_MAX} of them. */
  steps: string[]
  proofUrl: string
  /** The checked radio button. */
  state: V1StateChoice
}

/** What is wrong, under the input it is about. */
export interface V1PlanFieldErrors {
  definition?: string
  /** By the position of the step input. */
  steps: (string | undefined)[]
  proofUrl?: string
}

const NO_ERRORS: V1PlanFieldErrors = { steps: [] }

/**
 * What became of a save of the dialog.
 * - `stored`: the server says the plan is stored
 * - `not stored`: refused, or the request broke off; a toast says why
 * - `unconfirmed`: no answer in time. The plan may be stored all the same
 */
export type V1PlanSaveOutcome = 'stored' | 'not stored' | 'unconfirmed'

/** The last save this dialog sent, and the plan it was to replace. */
interface SentSave {
  edit: V1PlanEdit
  /** The inputs as they stood then: the edit holds them trimmed. */
  fields: V1PlanFields
  replacedPlan: V1Plan | null
}

interface UseV1PlanFormReturn {
  /** The plan the dialog opened with; the inputs started from it. */
  openedPlan: V1Plan | null
  fields: V1PlanFields
  /**
   * What is wrong now with the inputs the last Save found wrong. An input that
   * was right then is not named before the next Save.
   */
  errors: V1PlanFieldErrors
  /**
   * The inputs or the state differ from what the dialog opened with, or from
   * what it sent once that is stored ({@link isSentSaveStored}).
   */
  hasUnsavedChanges: boolean
  /**
   * The plan on the card is another one than the dialog opened with, and not
   * what this dialog sent. That one can arrive while the dialog is still
   * open: a save without an answer in time may be stored all the same.
   */
  hasPlanChanged: boolean
  /**
   * The card shows the plan this dialog sent last. After a save without an
   * answer it is the news that the plan was stored.
   */
  isSentSaveStored: boolean
  editDefinition: (definition: string) => void
  editStep: (inputIndex: number, text: string) => void
  editProofUrl: (proofUrl: string) => void
  /** Checks a radio button of the state, by its value. */
  chooseState: (radioValue: string) => void
  /**
   * What the dialog holds, or `null` with the messages already on screen, so
   * the caller can move the focus to the first wrong input.
   */
  readEdit: () => V1PlanEdit | null
  /** Sends an edit through `save` and answers what `save` answered. */
  sendEdit: (
    edit: V1PlanEdit,
    save: (edit: V1PlanEdit) => Promise<V1PlanSaveOutcome>,
  ) => Promise<V1PlanSaveOutcome>
}

/**
 * Holds the form of one opening of the v1 plan dialog. Called by
 * {@link V1PlanDialog}.
 *
 * @param plan - The plan of the card as the board has it now. The first value
 *   fills the inputs; a later one only raises `hasPlanChanged`.
 * @returns See {@link UseV1PlanFormReturn}.
 * @example
 * const { fields, editDefinition, readEdit, sendEdit } = useV1PlanForm(plan)
 * const edit = readEdit()
 * if (edit && (await sendEdit(edit, onSave)) === 'stored') onClose()
 */
export function useV1PlanForm(plan: V1Plan | null): UseV1PlanFormReturn {
  const [openedPlan] = useState(plan)
  const [fields, setFields] = useState(() => toV1PlanFields(plan))
  const [errorsAtSave, setErrorsAtSave] = useState(NO_ERRORS)
  const [sentSave, setSentSave] = useState<SentSave | null>(null)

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

  const chooseState = (radioValue: string): void => {
    const state = V1_STATE_CHOICES.find((choice) => choice === radioValue)
    if (state) setFields((previous) => ({ ...previous, state }))
  }

  const readEdit = (): V1PlanEdit | null => {
    const checked = checkV1PlanFields(fields)
    // flushSync: the inputs are marked invalid once this returns
    flushSync(() =>
      setErrorsAtSave('errors' in checked ? checked.errors : NO_ERRORS),
    )
    return 'edit' in checked ? checked.edit : null
  }

  const sendEdit = async (
    edit: V1PlanEdit,
    save: (edit: V1PlanEdit) => Promise<V1PlanSaveOutcome>,
  ): Promise<V1PlanSaveOutcome> => {
    setSentSave({ edit, fields, replacedPlan: plan })
    return save(edit)
  }

  const isOwnSave =
    plan !== null && sentSave !== null && isStoredSave(plan, sentSave)

  return {
    openedPlan,
    fields,
    errors: recheckWrongInputs(errorsAtSave, fields),
    hasUnsavedChanges: !isSameFields(
      fields,
      isOwnSave ? sentSave.fields : toV1PlanFields(openedPlan),
    ),
    hasPlanChanged: !isOwnSave && !isSameV1Plan(openedPlan, plan),
    isSentSaveStored: isOwnSave,
    editDefinition,
    editStep,
    editProofUrl,
    chooseState,
    readEdit,
    sendEdit,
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
    state: toV1StateChoice(plan),
  }
}

/**
 * Whether a plan is what a save of this dialog stored. A step an agent ticked
 * meanwhile and a release it closed the plan with are news, also when the text
 * and the state are the same. The dates are the server's: they do not count.
 */
function isStoredSave(plan: V1Plan, { edit, replacedPlan }: SentSave): boolean {
  return (
    toV1StateChoice(plan) === edit.state &&
    isSameV1Plan(plan, {
      ...toSavedV1Plan(replacedPlan, edit),
      approvedAt: plan.approvedAt,
      doneAt: plan.doneAt,
    })
  )
}

/** Whether two sets of inputs hold the same characters and the same state. */
function isSameFields(first: V1PlanFields, second: V1PlanFields): boolean {
  return (
    first.state === second.state &&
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
 * - `{ edit }`: trimmed, ready to send
 * - `{ errors }`: one message under each wrong input
 * @example
 * checkV1PlanFields({ definition: 'A user can sign in.', steps: ['', 'README.md exists', ''], proofUrl: '', state: 'draft' })
 * // => { edit: { definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null, state: 'draft' } }
 */
function checkV1PlanFields(
  fields: V1PlanFields,
): { edit: V1PlanEdit } | { errors: V1PlanFieldErrors } {
  // Each step keeps the position of its input, so its message stands there
  const filledSteps = fields.steps
    .map((text, inputIndex) => ({ text: text.trim(), inputIndex }))
    .filter(({ text }) => text !== '')
  const parsed = v1PlanEditSchema.safeParse({
    definition: fields.definition,
    steps: filledSteps.map(({ text }) => text),
    proofUrl: fields.proofUrl.trim() === '' ? null : fields.proofUrl,
    state: fields.state,
  })
  if (parsed.success) return { edit: parsed.data }

  const errors: V1PlanFieldErrors = { steps: [] }
  for (const { path, message } of parsed.error.issues) {
    const [field, position] = path
    if (field === 'definition') {
      errors.definition ??= message
    } else if (field === 'proofUrl') {
      errors.proofUrl ??= message
    } else if (field === 'steps') {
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
 * Checks the inputs that were wrong at the last Save again, as they are now:
 * each keeps a message until it is right. Another input can settle one: a
 * changed step ends a repeat, and any step ends the need for a proof link.
 */
function recheckWrongInputs(
  errorsAtSave: V1PlanFieldErrors,
  fields: V1PlanFields,
): V1PlanFieldErrors {
  // Before the first failed Save no input is named
  if (errorsAtSave === NO_ERRORS) return NO_ERRORS
  const checked = checkV1PlanFields(fields)
  if ('edit' in checked) return NO_ERRORS
  const { errors } = checked

  return {
    definition: errorsAtSave.definition && errors.definition,
    steps: errorsAtSave.steps.map(
      (messageAtSave, inputIndex) => messageAtSave && errors.steps[inputIndex],
    ),
    proofUrl: errorsAtSave.proofUrl && errors.proofUrl,
  }
}
