/**
 * useV1DoneOffer Hook
 *
 * "Mark v1 Done" in the toast of a repository that was moved to `Shipped`.
 * `Done` as a stage and a v1 plan that is done are two things: a repository
 * can ship without a plan, and one that reached v1 can stay active. So the one
 * never sets the other. It is offered, and the owner presses.
 */

import { nanoid } from '@reduxjs/toolkit'
import { useRouter } from 'next/navigation'
import { useCallback } from 'react'
import { toast } from 'sonner'

import { writeV1Plan } from '@/lib/actions/project-info'
import type { V1Plan, V1PlanEdit } from '@/lib/models/domain'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import {
  portfolioSaveDropped,
  portfolioSaveStarted,
  portfolioSaveStored,
} from '@/lib/redux/slices/portfolioSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { readV1State } from '@/lib/utils/read-v1-state'
import { reportBrokenSave } from '@/lib/utils/report-broken-save'
import { toSavedV1Plan } from '@/lib/utils/to-saved-v1-plan'

import { warnWhenOverdue, type SaveOffer } from './usePortfolio'

/** First line of the toast when the plan was not marked done, as on a card. */
const FAILURE_TITLE = 'Failed to mark v1 done'

/**
 * Offers to mark the v1 plan of a repository done.
 *
 * A press writes the plan as the v1 plan dialog does with the state "v1 done":
 * its text stays and every step counts as done. It sends the plan the page had
 * when the repository was moved, so one that changed since is refused, and the
 * page is loaded anew. The plan shows as done at once, in the slice
 * `portfolio`: the next `Ship` offers nothing. The stage is left alone,
 * whatever becomes of the plan.
 *
 * Called once by {@link FocusBoard}.
 *
 * @returns A function that never changes. It takes a repository and returns
 *   the offer for its toast, `undefined` when there is nothing to mark: it is
 *   on no board, or its plan is missing, a draft or done.
 * @example
 * const offerV1Done = useV1DoneOffer()
 * void saveChange([repository], { stage: 'Done' }, offerV1Done(repository))
 */
export function useV1DoneOffer(): (
  repository: PortfolioRepository,
) => SaveOffer | undefined {
  const dispatch = useAppDispatch()
  const router = useRouter()

  return useCallback(
    (repository) => {
      const { cards, v1Plan } = repository
      // The plan is that of the repository, whichever card it goes through
      const [card] = cards
      const state = readV1State(v1Plan)
      if (!card || !v1Plan || (state !== 'approved' && state !== 'ready')) {
        return undefined
      }

      const markDone = async (): Promise<void> => {
        const saveId = nanoid()
        const edit = toDoneEdit(v1Plan)
        dispatch(
          portfolioSaveStarted({
            saveId,
            repositoryIds: [repository.id],
            change: { v1Plan: toSavedV1Plan(v1Plan, edit) },
          }),
        )
        const answer = writeV1Plan(card.id, v1Plan, edit)
        void warnWhenOverdue(saveId, answer, 'writeV1Plan')
        try {
          const result = await answer
          if (result.success) {
            const { data: storedPlan } = result
            dispatch(
              portfolioSaveStored({
                saveId,
                change: { v1Plan: storedPlan },
                // The server takes this time right before it writes
                savedAt: Date.parse(storedPlan?.doneAt ?? ''),
              }),
            )
            toast.success(`${repository.fullName} marked v1 done`)
            return
          }
          dispatch(portfolioSaveDropped(saveId))
          if (result.errorCode === 'V1_PLAN_CHANGED') {
            router.refresh()
            toast.warning(result.error, {
              description: `${repository.fullName} was not marked v1 done. The page loads the current plan.`,
            })
            return
          }
          toast.error(FAILURE_TITLE, { description: result.error })
        } catch (error) {
          dispatch(portfolioSaveDropped(saveId))
          reportBrokenSave(error, FAILURE_TITLE, 'writeV1Plan')
        }
      }

      let isPressed = false
      return {
        label: 'Mark v1 Done',
        onClick: (): void => {
          // The second press of a double-click would send a plan that is not
          // the stored one any more
          if (isPressed) return
          isPressed = true
          void markDone()
        },
      }
    },
    [dispatch, router],
  )
}

/** The plan as the v1 plan dialog saves it with the state "v1 done". */
function toDoneEdit(plan: V1Plan): V1PlanEdit {
  return {
    definition: plan.definition,
    steps: plan.steps.map(({ text }) => text),
    proofUrl: plan.proofUrl,
    state: 'done',
  }
}
