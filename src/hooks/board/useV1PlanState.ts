/**
 * useV1PlanState Hook
 *
 * The v1 plans of the repositories on a board, and the four changes the owner
 * makes on a card: Approve, a tick, Mark v1 Done and Clear v1 Plan.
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
} from '@/lib/actions/project-info'
import type { ActionResult } from '@/lib/actions/types'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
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
import { reportUnconfirmedBoardSave } from '@/lib/utils/report-unconfirmed-board-save'

import { useServerValuesByCard } from './useServerValuesByCard'

/** First line of the toast when a change was not saved, by what was pressed. */
const FAILURE_TITLES: Record<V1PlanAction['type'], string> = {
  approve: 'Failed to approve the v1 plan',
  checkStep: 'Failed to save the step',
  markDone: 'Failed to mark v1 done',
  clear: 'Failed to clear the v1 plan',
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
}

/**
 * Holds the v1 plans of a board and sends the changes made on a card. Called
 * once by {@link KanbanBoard}.
 *
 * - One change per card at a time: a second press before the answer would
 *   carry a plan from before it.
 * - A plan that changed meanwhile is refused by the server. The board is
 *   fetched again, and the plan it brings is shown. The card takes the
 *   keyboard focus: that plan may not have the control that was pressed.
 * - A confirmation (Clear v1 Plan) sends the plan it asked about, so a plan a
 *   fetch put on the card while the question was open is refused too.
 * - An answer that does not come within the time limit of
 *   {@link trackBoardWrite}, or a request that breaks off, gives the controls
 *   back and says so. What was saved is unknown, so the board fetch that
 *   follows is shown whatever it brings, also the plan this tab was sent
 *   first. A late answer itself is not shown: the board is fetched once more.
 * - The controls are disabled while they wait, and a disabled control loses
 *   the keyboard focus. When they come back, the pressed one takes it again,
 *   or the card when that control is gone (Approve, once it is approved).
 *
 * @param params - See {@link UseV1PlanStateParams}.
 * @returns The plans, the cards that wait, and the handler of a press.
 * @example
 * const { v1Plans, pendingV1PlanCardIds, handleV1PlanAction } = useV1PlanState({
 *   initialV1Plans, fetchedV1Plans,
 * })
 * await handleV1PlanAction('card-1', { type: 'approve' })
 * await handleV1PlanAction('card-1', { type: 'clear' }, planTheQuestionShowed)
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

  const handleV1PlanAction = useCallback(
    async (
      cardId: string,
      action: V1PlanAction,
      shownPlan?: V1Plan,
    ): Promise<void> => {
      // A confirmation names the plan it asked about: a fetch may have put
      // another one on the card while the question was open
      const drawnPlan = shownPlan ?? v1Plans[cardId]
      if (!drawnPlan || pendingV1PlanCardIds.has(cardId)) return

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

      setPendingV1PlanCardIds((previous) => new Set(previous).add(cardId))
      try {
        const result = await trackBoardWrite(
          dispatch,
          sendV1PlanAction(cardId, drawnPlan, action),
          () => {
            isOverdue = true
            // What was saved is unknown: the fetches trackBoardWrite sends
            // now and after a late answer are shown whatever they bring
            forgetServerCopy(cardId)
            giveControlsBack('pressed control')
            reportUnconfirmedBoardSave(`v1Plan.${action.type}`)
          },
        )
        // Too late to show: the owner may have pressed something else since,
        // and trackBoardWrite fetches the board once more
        if (isOverdue) return

        if (result.success) {
          giveControlsBack('pressed control', () =>
            setV1Plan(cardId, () => result.data),
          )
          return
        }
        if (result.errorCode === 'V1_PLAN_CHANGED') {
          // The fetch below draws the block anew and may take the pressed
          // control away
          giveControlsBack('card')
          // The plan on the card is known to be old, whatever the last copy
          // from the server was
          forgetServerCopy(cardId)
          dispatch(boardRefreshRequested())
          toast.warning(result.error, {
            description: 'Nothing was saved. The card loads the current plan.',
          })
          return
        }
        giveControlsBack('pressed control')
        toast.error(FAILURE_TITLES[action.type], { description: result.error })
      } catch (error) {
        Sentry.captureException(error, {
          tags: { action: `v1Plan.${action.type}` },
        })
        if (isOverdue) return
        // The request broke off, so the change may be stored all the same:
        // the fetch reportThrownBoardSave asks for is shown whatever it brings
        forgetServerCopy(cardId)
        giveControlsBack('pressed control')
        reportThrownBoardSave(dispatch, FAILURE_TITLES[action.type], 'restored')
      }
    },
    [v1Plans, pendingV1PlanCardIds, dispatch, setV1Plan, forgetServerCopy],
  )

  return { v1Plans, pendingV1PlanCardIds, handleV1PlanAction }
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
