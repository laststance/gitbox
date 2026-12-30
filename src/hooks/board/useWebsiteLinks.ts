/**
 * useWebsiteLinks Hook
 *
 * The saved websites of the repositories on a board, and the save of the Set
 * Website dialog. The title of a card opens the first one.
 *
 * The state lives with the board and not with the card, as the comments and
 * the v1 plans do: a card that is dragged to another column is mounted anew.
 */

import * as Sentry from '@sentry/nextjs'
import { useCallback } from 'react'

import { setWebsite } from '@/lib/actions/project-info'
import {
  boardRefreshRequested,
  trackBoardWrite,
} from '@/lib/redux/slices/boardSyncSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { captureUnconfirmedBoardSave } from '@/lib/utils/report-unconfirmed-board-save'

import { useServerValuesByCard } from './useServerValuesByCard'

/** Name of the save in the reports to Sentry. */
const SAVE_NAME = 'setWebsite'

/**
 * What became of a save of the Set Website dialog, which says it itself.
 * - `stored`: the title opens the new address
 * - `changed`: other websites are saved than the dialog knew. Nothing was
 *   written, and the board is fetched again
 * - `refused`: `message` says why
 * - `unconfirmed`: no answer in time, or the request broke off. It may be
 *   stored all the same
 */
export type WebsiteSaveOutcome =
  | { status: 'stored' }
  | { status: 'changed'; message: string }
  | { status: 'refused'; message: string }
  | { status: 'unconfirmed' }

interface UseWebsiteLinksParams {
  /**
   * Website links the page was sent with, plus those of repositories added on
   * this page. Pass the same object until it changes
   * ({@link useServerValuesByCard}).
   */
  initialWebsiteLinks: Record<string, string[]>
  /** Website links of a refetch that was applied, `null` until then. */
  fetchedWebsiteLinks: Record<string, string[]> | null
}

interface UseWebsiteLinksReturn {
  /** Card id → addresses of the links of the type Website. */
  websiteLinks: Record<string, string[]>
  /**
   * Sends what was typed, with the saved websites the dialog knew. Never
   * rejects. The dialog cannot close while it waits, so one is sent at a time.
   */
  saveWebsite: (
    cardId: string,
    shownWebsites: string[],
    website: string,
  ) => Promise<WebsiteSaveOutcome>
}

/**
 * Holds the website links of a board and saves a changed one. Called once by
 * {@link KanbanBoard}.
 *
 * Nothing is shown before the server has answered. An answer that does not
 * come within the time limit of {@link trackBoardWrite} is `unconfirmed`; the
 * board is fetched then, and once more after a late answer.
 *
 * @param params - See {@link UseWebsiteLinksParams}.
 * @returns The website links and the save of the dialog.
 * @example
 * const { websiteLinks, saveWebsite } = useWebsiteLinks({ initialWebsiteLinks, fetchedWebsiteLinks })
 * await saveWebsite('card-1', [], 'https://a.test') // => { status: 'stored' }
 */
export function useWebsiteLinks(
  params: UseWebsiteLinksParams,
): UseWebsiteLinksReturn {
  const dispatch = useAppDispatch()
  const { values: websiteLinks, setValue: setWebsiteLinks } =
    useServerValuesByCard({
      initialValues: params.initialWebsiteLinks,
      fetchedValues: params.fetchedWebsiteLinks,
    })

  const saveWebsite = useCallback(
    async (
      cardId: string,
      shownWebsites: string[],
      website: string,
    ): Promise<WebsiteSaveOutcome> => {
      let isOverdue = false
      // The dialog learns at the time limit that nothing is known. The request
      // may never settle, so this does not wait for it
      let resolveOverdue = (_outcome: WebsiteSaveOutcome): void => undefined
      const overdue = new Promise<WebsiteSaveOutcome>((resolve) => {
        resolveOverdue = resolve
      })

      const readAnswer = async (): Promise<WebsiteSaveOutcome> => {
        try {
          const result = await trackBoardWrite(
            dispatch,
            setWebsite(cardId, shownWebsites, website),
            () => {
              isOverdue = true
              captureUnconfirmedBoardSave(SAVE_NAME)
              resolveOverdue({ status: 'unconfirmed' })
            },
          )
          // Too late to show here: trackBoardWrite fetches the board once more
          if (isOverdue) return { status: 'unconfirmed' }

          if (result.success) {
            setWebsiteLinks(cardId, () => result.data)
            return { status: 'stored' }
          }
          if (result.errorCode === 'WEBSITE_CHANGED') {
            dispatch(boardRefreshRequested())
            return { status: 'changed', message: result.error }
          }
          return { status: 'refused', message: result.error }
        } catch (error) {
          Sentry.captureException(error, { tags: { action: SAVE_NAME } })
          // The request broke off, so the website may be stored all the same.
          // An overdue one has its fetch from trackBoardWrite
          if (!isOverdue) dispatch(boardRefreshRequested())
          return { status: 'unconfirmed' }
        }
      }

      return Promise.race([readAnswer(), overdue])
    },
    [dispatch, setWebsiteLinks],
  )

  return { websiteLinks, saveWebsite }
}
