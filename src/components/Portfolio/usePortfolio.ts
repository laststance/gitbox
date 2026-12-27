/**
 * usePortfolio Hook
 *
 * The repositories of a page with everything that changes after the page has
 * loaded: the counts of issues and pull requests, CI and the last human
 * commit, which arrive later, and the stage, priority and next action the user
 * saves.
 */

import { nanoid } from '@reduxjs/toolkit'
import * as Sentry from '@sentry/nextjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast, type ExternalToast } from 'sonner'

import { saveRepositoryPortfolio } from '@/lib/actions/repository-portfolio'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import { PAGE_OUT_OF_DATE_MESSAGE } from '@/lib/constants/stale-page'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import type {
  PortfolioChange,
  PortfolioRepository,
} from '@/lib/portfolio/model'
import { hasToWait } from '@/lib/portfolio/views'
import {
  collectChanges,
  portfolioSaveDropped,
  portfolioSaveStarted,
  portfolioSaveStored,
} from '@/lib/redux/slices/portfolioSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import { isStalePageAction } from '@/lib/utils/is-stale-page-action'
import { reloadPage } from '@/lib/utils/reload-page'
import { settleWithin } from '@/lib/utils/settle-within'

/** How many toasts of {@link describeSavedToast} have left the page. */
let closedSavedToastCount = 0

/** Id of the toast the next save that lands is told in. */
const readSavedToastId = (): string =>
  `portfolio-saved-${closedSavedToastCount}`

/**
 * One toast for the saves that landed: sorting many repositories stacks none,
 * because a new one is laid over the one on the page.
 *
 * It names what it has not: Sonner lays the new one over the old one key by
 * key, and the buttons of the move before would stay on it.
 *
 * A toast that is leaving takes no part in this. Sonner takes it off the page
 * 200ms after its button was pressed, by its id, and a new one with that id
 * would leave with it: "Undo" was answered faster than that, and its message
 * was gone at once. So the next toast gets another id
 * ({@link retireSavedToast}).
 */
function describeSavedToast() {
  return {
    id: readSavedToastId(),
    duration: undefined,
    action: undefined,
    cancel: undefined,
    classNames: undefined,
    onAutoClose: ({ id }) => retireSavedToast(id),
    onDismiss: ({ id }) => retireSavedToast(id),
  } satisfies ExternalToast
}

/**
 * Gives the next save a toast of its own. Called when the one on the page
 * starts to leave: a press on one of its buttons, a swipe, or its time is up.
 *
 * @param toastId - The toast that leaves. One that was followed by another
 *   already changes nothing.
 */
function retireSavedToast(toastId: number | string): void {
  if (toastId === readSavedToastId()) closedSavedToastCount += 1
}

/**
 * A size for a finger, and a frame that tells which of the two has the focus:
 * Sonner's is a shadow that nobody sees on a dark toast.
 */
const TOAST_BUTTON_CLASS =
  'pointer-coarse:h-11! pointer-coarse:px-3! focus-visible:outline-solid! focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-foreground!'

/**
 * Two buttons go under the text, at its right end: beside them a phone leaves
 * the text 130px. `!`, because Sonner's own styles stand in no layer and win
 * over the utilities.
 */
const TWO_BUTTON_TOAST_CLASSES = {
  toast: 'flex-wrap!',
  // All but the icon and its gap
  content: 'basis-[calc(100%-1.75rem)]!',
  cancelButton: `ml-auto! ${TOAST_BUTTON_CLASS}`,
  actionButton: `ml-0! ${TOAST_BUTTON_CLASS}`,
} satisfies ExternalToast['classNames']

/** One toast for the saves without an answer, however many wait behind the first. */
const UNCONFIRMED_TOAST_ID = 'portfolio-save-unconfirmed'

const RELOAD_PAGE_ACTION = { label: 'Reload page', onClick: reloadPage }

/**
 * What a save is about: its id is sent, its name is told to the user, and its
 * stage is the one "Undo" brings back.
 */
export type SaveTarget = Pick<PortfolioRepository, 'id' | 'fullName' | 'stage'>

/** What a toast offers besides "Undo" once the server has stored a stage. */
export interface SaveOffer {
  label: string
  /** Sonner closes the toast with the press. A double-click calls it twice. */
  onClick: () => void
}

/**
 * Saves one change for one or many repositories. Shows it at once.
 *
 * @param offer - Stands in the toast of a stored stage. A save nobody has
 *   confirmed offers nothing.
 * @returns `true` once the server has stored it. `false` when it was refused
 *   or broke off, and after 15 seconds without an answer; a toast says which.
 */
export type SaveChange = (
  targets: readonly SaveTarget[],
  change: PortfolioChange,
  offer?: SaveOffer,
) => Promise<boolean>

interface UsePortfolioReturn {
  /** The repositories as the page shows them. */
  repositories: PortfolioRepository[]
  /**
   * Whether a view, a filter or a sort order still waits for GitHub
   * ({@link hasToWait}). Another function once something has arrived.
   */
  isWaitingFor: (id: string) => boolean
  /** Never changes, so a row that gets it is not drawn again for it. */
  saveChange: SaveChange
}

/**
 * Holds the repositories of a page and saves what the user decides about
 * them. Called once by {@link RepositoryInbox}, {@link FocusBoard} and
 * {@link ProjectCockpit}.
 *
 * What the server sent and the changes since are kept apart
 * ({@link collectChanges}); the page shows the second over the first. So a
 * save locks nothing, a second change can be made before the first is
 * answered, and a refusal takes back its own change only:
 *
 * - stored: the change stays. A new stage can be undone from its toast, which
 *   can offer one thing more ({@link SaveOffer})
 * - refused, or the connection broke off: the change goes, and what was there
 *   before it shows again
 * - no answer in 15 seconds, or none from the database: the change stays, and
 *   the user is told that nobody knows. An answer that comes later still counts
 *
 * @param portfolio - What {@link loadPortfolio} returned. The same object
 *   until the server sends the page again.
 * @returns See {@link UsePortfolioReturn}.
 * @example
 * const { repositories, saveChange } = usePortfolio(portfolio)
 * await saveChange([repository], { stage: 'Active' }) // => true
 */
export function usePortfolio(portfolio: Portfolio): UsePortfolioReturn {
  const {
    repositories: sentRepositories,
    openWorkById,
    defaultBranchById,
    loadedAt,
  } = portfolio
  const dispatch = useAppDispatch()
  const saves = useAppSelector((state) => state.portfolio.saves)
  const openWork = useArrived(openWorkById)
  const defaultBranch = useArrived(defaultBranchById)

  const answeredRepositories = useMemo(() => {
    // As the server sent them: everything that arrives later is loading
    if (!openWork.byId && !defaultBranch.byId) return sentRepositories
    return sentRepositories.map((repository): PortfolioRepository => ({
      ...repository,
      // A repository only the next answer can name is still loading
      openWork: { status: openWork.isLatest ? 'unavailable' : 'loading' },
      defaultBranch: {
        status: defaultBranch.isLatest ? 'unavailable' : 'loading',
      },
      ...openWork.byId?.[repository.id],
      ...defaultBranch.byId?.[repository.id],
    }))
  }, [sentRepositories, openWork, defaultBranch])
  const isLoadingOpenWork = openWork.byId === null
  const isLoadingDefaultBranch = defaultBranch.byId === null
  const isWaitingFor = useCallback(
    (id: string): boolean =>
      hasToWait(id, {
        openWork: isLoadingOpenWork,
        defaultBranch: isLoadingDefaultBranch,
      }),
    [isLoadingOpenWork, isLoadingDefaultBranch],
  )
  const repositories = useMemo(() => {
    const changes = collectChanges(saves, loadedAt)
    return answeredRepositories.map((repository) => {
      const change = changes.get(repository.id)
      // Without a change the same object, so its row is not drawn again
      return change ? { ...repository, ...change } : repository
    })
  }, [answeredRepositories, saves, loadedAt])

  const saveChange = useCallback<SaveChange>(
    // Named, because the "Undo" of its toast is a save as well
    async function save(targets, change, offer?: SaveOffer) {
      if (targets.length === 0) return false
      const saveId = nanoid()
      const repositoryIds = targets.map(({ id }) => id)
      dispatch(portfolioSaveStarted({ saveId, repositoryIds, change }))

      const readAnswer = async (): Promise<boolean> => {
        try {
          const result = await saveInOrder(repositoryIds, change)
          if (
            !result.success &&
            result.errorCode === 'PORTFOLIO_SAVE_UNCONFIRMED'
          ) {
            // As after 15 seconds of silence: the change stays on screen
            reportUnconfirmedSave(saveId)
            return false
          }
          endWarning(saveId)
          if (!result.success) {
            dispatch(portfolioSaveDropped(saveId))
            toast.error('Failed to save the change', {
              description: result.error,
            })
            return false
          }
          dispatch(portfolioSaveStored({ saveId, ...result.data }))
          const savedToast = describeSavedToast()
          const undo = {
            label: 'Undo',
            onClick: (): void => {
              retireSavedToast(savedToast.id)
              const byOldStage = Map.groupBy(targets, (target) => target.stage)
              for (const [stage, moved] of byOldStage) {
                void save(moved, { stage })
              }
            },
          }
          toast.success(describeSavedChange(targets, change), {
            ...savedToast,
            // One press can move hundreds, and they leave the view with it
            ...(change.stage && {
              duration: TOAST_WITH_ACTION_DURATION_MS,
              ...(offer
                ? {
                    cancel: undo,
                    action: {
                      label: offer.label,
                      onClick: (): void => {
                        retireSavedToast(savedToast.id)
                        offer.onClick()
                      },
                    },
                    classNames: TWO_BUTTON_TOAST_CLASSES,
                  }
                : { action: undo }),
            }),
          })
          return true
        } catch (error) {
          endWarning(saveId)
          dispatch(portfolioSaveDropped(saveId))
          reportBrokenSave(error)
          return false
        }
      }

      const outcome = await settleWithin(
        readAnswer(),
        SERVER_ANSWER_TIME_LIMIT_MS,
      )
      if (outcome.status === 'answered') return outcome.answer
      reportUnconfirmedSave(saveId)
      return false
    },
    [dispatch],
  )

  return {
    repositories,
    isWaitingFor,
    saveChange,
  }
}

/** Settles when the last save was answered or broke off. Never rejects. */
let previousSave: Promise<unknown> = Promise.resolve()

/**
 * Sends a save once the one before it has been answered.
 *
 * Exists because two changes of one repository have to land in the order they
 * were made. Next.js queues Server Actions, but a change of the address sends
 * the waiting one at once, beside the one that is still on its way.
 */
async function saveInOrder(
  ...save: Parameters<typeof saveRepositoryPortfolio>
): ReturnType<typeof saveRepositoryPortfolio> {
  const answer = previousSave.then(async () => saveRepositoryPortfolio(...save))
  previousSave = answer.catch(() => undefined)
  return answer
}

/** An answer that has arrived, and whether it is the one of this page. */
interface Arrived<Facts> {
  /** By GitHub's repository id. `null` until the first has arrived. */
  byId: Record<number, Facts> | null
  /**
   * `false` while the server sent the page again and its answer is still on
   * the way: the one of before stays on screen meanwhile.
   */
  isLatest: boolean
}

/**
 * Waits for an answer of GitHub that streams in behind the page. The counts
 * and the default branches each have one, and neither waits for the other.
 */
function useArrived<Facts>(
  answer: Promise<Record<number, Facts>>,
): Arrived<Facts> {
  const [arrived, setArrived] = useState<{
    source: Promise<Record<number, Facts>>
    byId: Record<number, Facts>
  } | null>(null)

  useEffect(() => {
    let isCurrent = true
    const show = (byId: Record<number, Facts>): void => {
      if (isCurrent) setArrived({ source: answer, byId })
    }
    // The stream can break off with the connection: then nothing was read.
    // Both handlers in one call: React's promise returns nothing from `then`
    void answer.then(show, () => show({}))
    return (): void => {
      isCurrent = false
    }
  }, [answer])

  const isLatest = arrived?.source === answer
  const byId = arrived?.byId ?? null
  return useMemo(() => ({ byId, isLatest }), [byId, isLatest])
}

/** `laststance/nsx moved to Active`, `51 repositories moved to Active`. */
function describeSavedChange(
  targets: readonly SaveTarget[],
  change: PortfolioChange,
): string {
  const [first] = targets
  const subject =
    first && targets.length === 1
      ? first.fullName
      : `${targets.length.toLocaleString('en-US')} repositories`
  return change.stage
    ? `${subject} moved to ${change.stage}`
    : `${subject} saved`
}

/**
 * Tells the user that a save had no answer: the request broke off, or this
 * page is older than the server. Called by {@link usePortfolio} and
 * {@link useV1DoneOffer}, once the old value is back on the page.
 *
 * @param error - What the Server Action threw.
 * @param title - First line of the toast.
 * @param action - Name of the Server Action, for Sentry.
 * @example
 * reportBrokenSave(error, 'Failed to mark v1 done', 'writeV1Plan')
 */
export function reportBrokenSave(
  error: unknown,
  title = 'Failed to save the change',
  action = 'saveRepositoryPortfolio',
): void {
  Sentry.captureException(error, { tags: { action } })
  if (!navigator.onLine) {
    toast.error(title, {
      description: "You're offline. Try again when the connection is back.",
    })
    return
  }
  toast.error(title, {
    description: isStalePageAction(error)
      ? PAGE_OUT_OF_DATE_MESSAGE
      : 'The connection broke off. Reload the page to see what was saved.',
    duration: TOAST_WITH_ACTION_DURATION_MS,
    action: RELOAD_PAGE_ACTION,
  })
}

/**
 * Warns when a save of another kind gets no answer in 15 seconds, with the
 * message the stages use, and takes it back when the answer comes after all.
 *
 * It runs beside the save and settles nothing: who waits for the save goes on
 * waiting. Called by {@link useRepositoryNote} and {@link useV1DoneOffer}.
 *
 * @param saveId - The save in the slice `portfolio`.
 * @param answer - Its answer. It may reject: the caller says why it failed.
 * @param action - Name of the Server Action, for Sentry.
 * @example
 * void warnWhenOverdue(saveId, upsertProjectInfo(cardId, { note, links }), 'upsertProjectInfo')
 */
export async function warnWhenOverdue(
  saveId: string,
  answer: Promise<unknown>,
  action: string,
): Promise<void> {
  const answered = answer.catch(() => undefined)
  const outcome = await settleWithin(answered, SERVER_ANSWER_TIME_LIMIT_MS)
  if (outcome.status === 'answered') return
  reportUnconfirmedSave(saveId, action)
  await answered
  endWarning(saveId)
}

/** The saves the user was told about because nobody knows how they ended. */
const unconfirmedSaveIds = new Set<string>()

function reportUnconfirmedSave(
  saveId: string,
  action = 'saveRepositoryPortfolio',
): void {
  unconfirmedSaveIds.add(saveId)
  Sentry.captureMessage('A portfolio save got no answer in time', {
    level: 'warning',
    tags: { action },
  })
  toast.warning('Could not confirm that the change was saved', {
    id: UNCONFIRMED_TOAST_ID,
    description: 'Reload the page to see what was saved.',
    duration: TOAST_WITH_ACTION_DURATION_MS,
    action: RELOAD_PAGE_ACTION,
  })
}

/** A late answer takes the warning away, once no other save lacks one. */
function endWarning(saveId: string): void {
  const wasUnconfirmed = unconfirmedSaveIds.delete(saveId)
  if (wasUnconfirmed && unconfirmedSaveIds.size === 0) {
    toast.dismiss(UNCONFIRMED_TOAST_ID)
  }
}
