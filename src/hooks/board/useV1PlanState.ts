/**
 * useV1PlanState Hook
 *
 * The v1 plans of the repositories on a board, and what the owner changes
 * about them: Approve, a tick, Mark v1 Done and Clear v1 Plan on a card, and
 * the text and the state saved in the v1 plan dialog.
 *
 * The state lives with the board and not with the card, as the comments do: a
 * card that is dragged to another column is mounted anew, and would show the
 * plan from before the last change again.
 *
 * Nothing is shown before the server has answered. The answer carries the
 * plan as it is stored, and the next change sends that plan back, so the
 * server can refuse a change of a plan the card did not show.
 */

import * as Sentry from '@sentry/nextjs'
import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import { match } from 'ts-pattern'

import {
  approveV1Plan,
  checkV1Step,
  clearV1Plan,
  markV1Done,
  writeV1Plan,
} from '@/lib/actions/project-info'
import type { ActionResult } from '@/lib/actions/types'
import type { V1Plan, V1PlanAction, V1PlanEdit } from '@/lib/models/domain'
import {
  boardRefreshRequested,
  trackBoardWrite,
} from '@/lib/redux/slices/boardSyncSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { toRepoCardId } from '@/lib/types/brands'
import { findRepoCardElement } from '@/lib/utils/card-focus-target'
import { isHTMLElement } from '@/lib/utils/dom'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'
import { reportThrownBoardSave } from '@/lib/utils/notify-failed-board-save'
import {
  captureUnconfirmedBoardSave,
  reportUnconfirmedBoardSave,
} from '@/lib/utils/report-unconfirmed-board-save'

import { useServerValuesByCard } from './useServerValuesByCard'
import type { V1PlanSaveOutcome } from './useV1PlanForm'

/** First line of the toast when a change was not saved, by what was pressed. */
const FAILURE_TITLES: Record<V1PlanAction['type'], string> = {
  approve: 'Failed to approve the v1 plan',
  checkStep: 'Failed to save the step',
  markDone: 'Failed to mark v1 done',
  clear: 'Failed to clear the v1 plan',
}

/** One change of a card's v1 plan, ready to be sent. */
interface V1PlanRequest {
  cardId: string
  /** What the failure reports call it: `v1Plan.<name>`. */
  name: V1PlanAction['type'] | 'write'
  /** First line of the toast when it was not saved. */
  failureTitle: string
  /** Calls the Server Action. */
  send: () => Promise<ActionResult<V1Plan | null>>
  /** Where the focus goes when the plan turns out to have changed. */
  focusTargetWhenChanged: FocusTargetAfterAnswer
  /** Tells the user, or only Sentry, that no answer came in time. */
  reportOverdue: (action: string) => void
}

interface UseV1PlanStateParams {
  /**
   * Plans the page was sent with, plus those of repositories added on this
   * page. Pass the same object until it changes
   * ({@link useServerValuesByCard}).
   */
  initialV1Plans: Record<string, V1Plan | null>
  /** Plans of a refetch that was applied, `null` until then. */
  fetchedV1Plans: Record<string, V1Plan | null> | null
}

interface UseV1PlanStateReturn {
  /** Card id → plan of its repository, `null` without one. */
  v1Plans: Record<string, V1Plan | null>
  /** Cards with a change on its way: their controls wait for the answer. */
  pendingV1PlanCardIds: ReadonlySet<string>
  /**
   * Sends one change, with the plan the card shows, or with `shownPlan`: the
   * plan a confirmation asked about.
   */
  handleV1PlanAction: (
    cardId: string,
    action: V1PlanAction,
    shownPlan?: V1Plan,
  ) => Promise<void>
  /**
   * Sends the text and the state of the v1 plan dialog, with the plan the
   * card shows, and resolves what became of it. A toast says why a plan was
   * not stored; that no answer came is for the dialog to say.
   */
  saveV1PlanEdit: (
    cardId: string,
    edit: V1PlanEdit,
  ) => Promise<V1PlanSaveOutcome>
}

/**
 * Holds the v1 plans of a board and sends the changes made to them. Called
 * once by {@link KanbanBoard}.
 *
 * - One change per card at a time: a second press before the answer would
 *   carry a plan from before it.
 * - A plan that changed meanwhile is refused by the server. The board is
 *   fetched again, and the plan it brings is shown. After a press on the card
 *   the card takes the keyboard focus: that plan may not have the control
 *   that was pressed. After a save of the dialog the pressed control takes it
 *   back: the dialog is modal and still open.
 * - A confirmation (Clear v1 Plan) sends the plan it asked about, so a plan a
 *   fetch put on the card while the question was open is refused too.
 * - An answer that does not come within the time limit of
 *   {@link trackBoardWrite} gives the controls back and says so: in a toast
 *   after a press on the card, in the dialog after its save. The board is
 *   fetched then and once more after a late answer, so that answer itself is
 *   not shown.
 * - The controls are disabled while they wait, and a disabled control loses
 *   the keyboard focus. When they come back, the pressed one takes it again,
 *   or the card when that control is gone (Approve, once it is approved).
 *
 * @param params - See {@link UseV1PlanStateParams}.
 * @returns The plans, the cards that wait, the handler of a press and the
 *   save of the dialog.
 * @example
 * const { v1Plans, pendingV1PlanCardIds, handleV1PlanAction, saveV1PlanEdit } =
 *   useV1PlanState({ initialV1Plans, fetchedV1Plans })
 * await handleV1PlanAction('card-1', { type: 'approve' })
 * await handleV1PlanAction('card-1', { type: 'clear' }, planTheQuestionShowed)
 * await saveV1PlanEdit('card-2', { definition: 'A user can sign in.', steps: [], proofUrl, state: 'approved' }) // => 'stored'
 */
export function useV1PlanState(
  params: UseV1PlanStateParams,
): UseV1PlanStateReturn {
  const dispatch = useAppDispatch()
  const {
    values: v1Plans,
    setValue: setV1Plan,
    forgetServerCopy,
  } = useServerValuesByCard({
    initialValues: params.initialV1Plans,
    fetchedValues: params.fetchedV1Plans,
    isSame: isSameV1Plan,
  })
  const [pendingV1PlanCardIds, setPendingV1PlanCardIds] = useState<
    ReadonlySet<string>
  >(new Set())

  /** Sends one change and shows what came of it. */
  const sendV1PlanRequest = useCallback(
    async (request: V1PlanRequest): Promise<V1PlanSaveOutcome> => {
      const { cardId, name } = request
      // One change per card: a second one would carry a plan from before it
      if (pendingV1PlanCardIds.has(cardId)) return 'not stored'

      const pressedControl = document.activeElement
      let isOverdue = false
      /** Shows what the answer changed and ends the wait, in one paint. */
      const giveControlsBack = (
        focusTarget: FocusTargetAfterAnswer,
        applyAnswer?: () => void,
      ): void => {
        // The focus can go only to what is on the page already
        flushSync(() => {
          applyAnswer?.()
          setPendingV1PlanCardIds(
            (previous) => new Set([...previous].filter((id) => id !== cardId)),
          )
        })
        returnFocusAfterAnswer(cardId, pressedControl, focusTarget)
      }

      // The caller learns at the time limit that nothing is known. The request
      // may never settle, so this does not wait for it
      let resolveOverdue = (_outcome: V1PlanSaveOutcome): void => undefined
      const overdue = new Promise<V1PlanSaveOutcome>((resolve) => {
        resolveOverdue = resolve
      })

      const readAnswer = async (): Promise<V1PlanSaveOutcome> => {
        try {
          const result = await trackBoardWrite(dispatch, request.send(), () => {
            isOverdue = true
            giveControlsBack('pressed control')
            request.reportOverdue(`v1Plan.${name}`)
            resolveOverdue('unconfirmed')
          })
          // Too late to show: the owner may have pressed something else since,
          // and trackBoardWrite fetches the board once more
          if (isOverdue) return 'unconfirmed'

          if (result.success) {
            giveControlsBack('pressed control', () =>
              setV1Plan(cardId, () => result.data),
            )
            return 'stored'
          }
          if (result.errorCode === 'V1_PLAN_CHANGED') {
            giveControlsBack(request.focusTargetWhenChanged)
            // The plan on the card is known to be old, whatever the last copy
            // from the server was
            forgetServerCopy(cardId)
            dispatch(boardRefreshRequested())
            toast.warning(result.error, {
              description:
                'Nothing was saved. The card loads the current plan.',
            })
            return 'not stored'
          }
          giveControlsBack('pressed control')
          toast.error(request.failureTitle, { description: result.error })
          return 'not stored'
        } catch (error) {
          Sentry.captureException(error, {
            tags: { action: `v1Plan.${name}` },
          })
          if (isOverdue) return 'unconfirmed'
          giveControlsBack('pressed control')
          // The request broke off, so the change may be stored all the same
          reportThrownBoardSave(dispatch, request.failureTitle, 'restored')
          return 'not stored'
        }
      }

      setPendingV1PlanCardIds((previous) => new Set(previous).add(cardId))
      return Promise.race([readAnswer(), overdue])
    },
    [pendingV1PlanCardIds, dispatch, setV1Plan, forgetServerCopy],
  )

  const handleV1PlanAction = useCallback(
    async (
      cardId: string,
      action: V1PlanAction,
      shownPlan?: V1Plan,
    ): Promise<void> => {
      // A confirmation names the plan it asked about: a fetch may have put
      // another one on the card while the question was open
      const drawnPlan = shownPlan ?? v1Plans[cardId]
      if (!drawnPlan) return

      await sendV1PlanRequest({
        cardId,
        name: action.type,
        failureTitle: FAILURE_TITLES[action.type],
        send: async () => sendV1PlanAction(cardId, drawnPlan, action),
        // The fetch that follows draws the block anew and may take the
        // pressed control away
        focusTargetWhenChanged: 'card',
        reportOverdue: reportUnconfirmedBoardSave,
      })
    },
    [v1Plans, sendV1PlanRequest],
  )

  const saveV1PlanEdit = useCallback(
    async (cardId: string, edit: V1PlanEdit): Promise<V1PlanSaveOutcome> =>
      sendV1PlanRequest({
        cardId,
        name: 'write',
        failureTitle: 'Failed to save the v1 plan',
        send: async () => writeV1Plan(cardId, v1Plans[cardId] ?? null, edit),
        focusTargetWhenChanged: 'pressed control',
        // The dialog is still open and says it, beside the text it could lose
        reportOverdue: captureUnconfirmedBoardSave,
      }),
    [v1Plans, sendV1PlanRequest],
  )

  return { v1Plans, pendingV1PlanCardIds, handleV1PlanAction, saveV1PlanEdit }
}

/**
 * Where the keyboard focus goes when the answer has come: back to the pressed
 * control, or to the card when the block is drawn anew from a fetch.
 */
type FocusTargetAfterAnswer = 'pressed control' | 'card'

/**
 * Puts the keyboard focus back where the press took it from, once the answer
 * has come. Called by {@link useV1PlanState} when it gives the controls back.
 *
 * A user who moved on while the change was on its way keeps their new place,
 * and one who pressed without a focus (a mouse in Safari) gets none. The card
 * takes the focus when the pressed control is gone, and when the block is
 * about to be drawn anew: then it also takes it from the pressed control.
 *
 * @param cardId - The card the press was made on.
 * @param pressedControl - What had the focus when the owner pressed.
 * @param focusTarget - `card` when a fetch will draw the block anew.
 * @example
 * returnFocusAfterAnswer('card-1', approveButton, 'pressed control') // focuses Approve, or the card once Approve is gone
 * returnFocusAfterAnswer('card-1', approveButton, 'card') // focuses the card
 * returnFocusAfterAnswer('card-1', dialogSaveButton, 'pressed control') // focuses Save again
 */
function returnFocusAfterAnswer(
  cardId: string,
  pressedControl: Element | null,
  focusTarget: FocusTargetAfterAnswer,
): void {
  if (!isHTMLElement(pressedControl) || pressedControl === document.body) return
  const { activeElement } = document
  const isFocusAtRest =
    activeElement === null || activeElement === document.body
  // The focus may still be on the pressed control when the answer came fast
  const isFocusOnPressedControl = activeElement === pressedControl
  if (!isFocusAtRest && !(focusTarget === 'card' && isFocusOnPressedControl)) {
    return
  }
  const elementToFocus =
    focusTarget === 'pressed control' && pressedControl.isConnected
      ? pressedControl
      : findRepoCardElement(toRepoCardId(cardId))
  elementToFocus?.focus()
}

/** Calls the Server Action of a press. */
async function sendV1PlanAction(
  cardId: string,
  drawnPlan: V1Plan,
  action: V1PlanAction,
): Promise<ActionResult<V1Plan | null>> {
  return match(action)
    .with({ type: 'approve' }, async () => approveV1Plan(cardId, drawnPlan))
    .with({ type: 'checkStep' }, async ({ step, done }) =>
      checkV1Step(cardId, drawnPlan, step, done),
    )
    .with({ type: 'markDone' }, async () => markV1Done(cardId, drawnPlan))
    .with({ type: 'clear' }, async () => clearV1Plan(cardId, drawnPlan))
    .exhaustive()
}
