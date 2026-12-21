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
  /** Sends one change, with the plan the card shows. */
  handleV1PlanAction: (cardId: string, action: V1PlanAction) => Promise<void>
}

/**
 * Holds the v1 plans of a board and sends the changes made on a card. Called
 * once by {@link KanbanBoard}.
 *
 * - One change per card at a time: a second press before the answer would
 *   carry a plan from before it.
 * - A plan that changed meanwhile is refused by the server. The board is
 *   fetched again, and the plan it brings is shown.
 * - An answer that does not come within the time limit of
 *   {@link trackBoardWrite} gives the controls back and says so. The board is
 *   fetched then and once more after a late answer, so that answer itself is
 *   not shown.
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
    async (cardId: string, action: V1PlanAction): Promise<void> => {
      const drawnPlan = v1Plans[cardId]
      if (!drawnPlan || pendingV1PlanCardIds.has(cardId)) return

      const pressedControl = document.activeElement
      let isOverdue = false
      /** Shows what the answer changed and ends the wait, in one paint. */
      const giveControlsBack = (applyAnswer?: () => void): void => {
        // The focus can go only to what is on the page already
        flushSync(() => {
          applyAnswer?.()
          setPendingV1PlanCardIds(
            (previous) => new Set([...previous].filter((id) => id !== cardId)),
          )
        })
        returnFocusToPressedControl(cardId, pressedControl)
      }

      setPendingV1PlanCardIds((previous) => new Set(previous).add(cardId))
      try {
        const result = await trackBoardWrite(
          dispatch,
          sendV1PlanAction(cardId, drawnPlan, action),
          () => {
            isOverdue = true
            giveControlsBack()
            reportUnconfirmedBoardSave(`v1Plan.${action.type}`)
          },
        )
        // Too late to show: the owner may have pressed something else since,
        // and trackBoardWrite fetches the board once more
        if (isOverdue) return

        if (result.success) {
          giveControlsBack(() => setV1Plan(cardId, () => result.data))
          return
        }
        giveControlsBack()
        if (result.errorCode === 'V1_PLAN_CHANGED') {
          // The plan on the card is known to be old, whatever the last copy
          // from the server was
          forgetServerCopy(cardId)
          dispatch(boardRefreshRequested())
          toast.warning(result.error, {
            description: 'Nothing was saved. The card loads the current plan.',
          })
          return
        }
        toast.error(FAILURE_TITLES[action.type], { description: result.error })
      } catch (error) {
        Sentry.captureException(error, {
          tags: { action: `v1Plan.${action.type}` },
        })
        if (isOverdue) return
        giveControlsBack()
        // The request broke off, so the change may be stored all the same
        reportThrownBoardSave(dispatch, FAILURE_TITLES[action.type], 'restored')
      }
    },
    [v1Plans, pendingV1PlanCardIds, dispatch, setV1Plan, forgetServerCopy],
  )

  return { v1Plans, pendingV1PlanCardIds, handleV1PlanAction }
}

/**
 * Puts the keyboard focus back where the press took it from. A user who moved
 * on while the change was on its way keeps their new place, and one who
 * pressed without a focus (a mouse in Safari) gets none.
 */
function returnFocusToPressedControl(
  cardId: string,
  pressedControl: Element | null,
): void {
  const isFocusAtRest =
    document.activeElement === null || document.activeElement === document.body
  if (!isFocusAtRest) return
  if (!isHTMLElement(pressedControl) || pressedControl === document.body) return
  const focusTarget = pressedControl.isConnected
    ? pressedControl
    : findRepoCardElement(toRepoCardId(cardId))
  focusTarget?.focus()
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
