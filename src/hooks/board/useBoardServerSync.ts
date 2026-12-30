/**
 * useBoardServerSync Hook
 *
 * The one place where board data from the server enters the Redux store, and
 * the one place that fetches the board again.
 *
 * The page data used to go straight into the store whenever it arrived. Data
 * fetched before a drag was saved does not contain that drag, so it moved the
 * card back on screen while the database kept the new place, until reload.
 *
 * A refetch is {@link getBoardBundle}. That fails on its own when the browser
 * says it is online and the server cannot be reached; `router.refresh()`
 * replaced the app with the browser's error page in that case. Each fetch has
 * an id, so an answer that arrives after the board was left and opened again
 * is dropped. A fetch that follows a write with no answer is
 * {@link fetchBoardBundle}: a Server Action would wait behind that write.
 * Try again after a read that is still waiting uses that route too, because
 * the first read has not left the queue.
 */

import * as Sentry from '@sentry/nextjs'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'

import { useOnlineStatus } from '@/hooks/use-online-status'
import { getBoardBundle } from '@/lib/actions/board-data'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import { PAGE_OUT_OF_DATE_MESSAGE } from '@/lib/constants/stale-page'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import { fetchBoardBundle } from '@/lib/fetch-board-bundle'
import type { RepoCardForRedux, StatusListDomain } from '@/lib/models/domain'
import { setRepoCards, setStatusLists } from '@/lib/redux/slices/boardSlice'
import {
  boardRefreshFailed,
  boardRefreshRequested,
  boardRefreshSent,
  selectIsBoardRefreshDue,
  selectMayApplyServerSnapshot,
  serverSnapshotApplied,
  serverSnapshotSkipped,
} from '@/lib/redux/slices/boardSyncSlice'
import {
  useAppDispatch,
  useAppSelector,
  useAppStore,
  type AppDispatch,
  type RootState,
} from '@/lib/redux/store'
import type { BoardId } from '@/lib/types/brands'
import type { FetchedBoardDetails } from '@/lib/utils/adopt-fetched-board-details'
import { isStalePageAction } from '@/lib/utils/is-stale-page-action'
import { reloadPage } from '@/lib/utils/reload-page'
import { settleWithin } from '@/lib/utils/settle-within'

/** Sonner id of the offline notice, so it can be taken down again. */
const OFFLINE_REFRESH_TOAST_ID = 'board-refresh-offline'

/** Sonner id of the failed-fetch notice, so a second failure replaces it. */
const FAILED_REFRESH_TOAST_ID = 'board-refresh-failed'

/**
 * Pages that were left, each known by the array of its columns.
 *
 * The router keeps a page it rendered and hands Back and Forward the same
 * objects again, however often. Such a page was read before everything that
 * happened since: here, on another page of the app, in another tab or by an
 * agent.
 */
const columnsOfLeftPages = new WeakSet<StatusListDomain[]>()

/** Columns of the board page that is mounted, `null` without one. */
let columnsOfMountedPage: StatusListDomain[] | null = null

/** The cards and columns of one board as the server sent them. */
interface BoardServerSnapshot {
  /** Board the data belongs to. */
  boardId: BoardId
  /** Columns from the page data. */
  statusLists: StatusListDomain[]
  /** Cards from the page data. */
  repoCards: RepoCardForRedux[]
  /**
   * Called when a refetch is applied, with that read's name, subtitle,
   * settings, comments and v1 plans. A fetch that is dropped is not reported. The page
   * props are not reported here: the hooks already start from them.
   */
  onAppliedDetails?: (details: FetchedBoardDetails) => void
}

/**
 * Puts the board's server data into the store and fetches the board again
 * when asked to, without ever replacing something the user just did. Called
 * once by {@link BoardPageClient}; {@link rollbackRepoCards} and
 * {@link rollbackStatusLists} ask for a fetch by dispatching
 * {@link boardRefreshRequested}.
 *
 * - Data of a board the store does not hold yet always goes in.
 * - Only a save passed to {@link trackBoardWrite} is counted as pending.
 *   `pendingWriteCount` is one number for the whole app, not one per board.
 *   While it is above zero and the store holds this board, arriving data for
 *   this board is dropped. The drop asks for another fetch. That fetch is
 *   sent when the count is zero and the refresh is for this board. A refresh
 *   left aimed at another board is not sent from here. Data for a different
 *   board is still applied.
 * - Page data is dropped when something was changed or saved here since the
 *   last snapshot, and the board is fetched once more.
 * - Page data that Back or Forward brings again is old: the store keeps this
 *   board, or shows the page data when it holds another one, and the board is
 *   fetched again. The comments and the v1 plans start from the page data, so
 *   they show their old values until that fetch answers.
 * - The answer to a fetch sent from here goes in only when the board did not
 *   change while the fetch was on its way; otherwise it is dropped and the
 *   board is fetched once more.
 * - An answer whose request id is no longer the one in flight is dropped.
 *   That is a fetch of a board that was left and opened again.
 * - A wanted fetch waits for pending writes to settle and for the browser to
 *   be online. While it waits for the connection, a notice says so.
 * - A fetch that fails on the way, or that is still waiting after 15 seconds,
 *   offers "Try again" and clears the in-flight mark, so a later read can be
 *   sent. A page whose build no longer has the action, or a read that finds
 *   no board, offers "Reload page": the same read would answer the same way.
 *   Leaving the board clears the mark without a notice.
 * - A fetch that is applied also reports the board name, the subtitle, the
 *   card display settings, the comments and the v1 plans through
 *   `onAppliedDetails`. A fetch that is dropped does not, so a read from
 *   before a save is not handed to the page.
 *
 * The store outlives this component: a board that is left and opened again
 * is mounted anew while the store still holds its cards. So nothing here may
 * depend on whether the component has rendered before: every decision reads
 * the store.
 *
 * @param serverSnapshot - Board id plus the columns and cards of the page data.
 * @example
 * useBoardServerSync({
 *   boardId,
 *   statusLists: initialData.statusLists,
 *   repoCards: initialData.repoCards,
 * })
 */
export function useBoardServerSync(serverSnapshot: BoardServerSnapshot): void {
  const { boardId, statusLists, repoCards, onAppliedDetails } = serverSnapshot
  const store = useAppStore()
  const dispatch = useAppDispatch()
  const isRefreshDue = useAppSelector(selectIsBoardRefreshDue)
  const isRefreshWanted = useAppSelector(
    (state) => state.boardSync.isRefreshWanted,
  )
  const refreshForBoardId = useAppSelector(
    (state) => state.boardSync.refreshForBoardId,
  )
  const hydratedBoardId = useAppSelector(
    (state) => state.boardSync.hydratedBoardId,
  )
  const isOnline = useOnlineStatus()
  const handledSnapshotRef = useRef<BoardServerSnapshot | null>(null)
  // False after this instance unmounts, so its fetch cannot write a board
  // that was opened again. A new instance has its own ref.
  const isMountedRef = useRef(true)

  // Remember the pages that were left. A page that is taken down and built
  // again in one go (React StrictMode, the E2E build's MSWProvider) is mounted
  // again before the microtask runs, and was not left.
  useLayoutEffect(() => {
    columnsOfMountedPage = statusLists
    return (): void => {
      columnsOfMountedPage = null
      queueMicrotask(() => {
        if (columnsOfMountedPage !== statusLists) {
          columnsOfLeftPages.add(statusLists)
        }
      })
    }
  }, [statusLists])

  // Server data → store. useLayoutEffect so the first paint has the board.
  useLayoutEffect(() => {
    // The data this instance already handled (React StrictMode runs effects
    // twice): nothing new
    const handledSnapshot = handledSnapshotRef.current
    if (
      handledSnapshot?.boardId === boardId &&
      handledSnapshot.statusLists === statusLists &&
      handledSnapshot.repoCards === repoCards
    ) {
      return
    }
    handledSnapshotRef.current = { boardId, statusLists, repoCards }

    const isRestoredPage = columnsOfLeftPages.has(statusLists)

    // Back to the board the store still holds: the store is at least as new
    // as that page. An answer still on its way belongs to the page that was
    // left, whose hook drops it.
    if (
      isRestoredPage &&
      store.getState().boardSync.hydratedBoardId === boardId
    ) {
      dispatch(boardRefreshRequested({ boardId, invalidateInFlight: true }))
      return
    }

    // Read before a save landed or before the board changed: keep what is on
    // screen and fetch again. The decision reads the store, never this
    // component's own state, because the store outlives the component.
    if (!selectMayApplyServerSnapshot(store.getState(), boardId)) {
      dispatch(boardRefreshRequested({ boardId, invalidateInFlight: true }))
      return
    }

    dispatch(setStatusLists(statusLists))
    dispatch(setRepoCards(repoCards))
    dispatch(serverSnapshotApplied(boardId))
    // Shown because the store has nothing of this board, and old all the same
    if (isRestoredPage) dispatch(boardRefreshRequested({ boardId }))
  }, [store, dispatch, boardId, statusLists, repoCards])

  useEffect(() => {
    isMountedRef.current = true
    return (): void => {
      isMountedRef.current = false
    }
  }, [])

  // Fetch the board again once that is due. Offline, it waits for the
  // connection: there is nothing to read.
  useEffect(() => {
    if (!isOnline) return
    // From the store, not from this render: a page that has just been opened
    // was rendered while the store still held the board before it
    const state = store.getState()
    if (!selectIsBoardRefreshDue(state)) return
    const {
      hydratedBoardId: storedBoardId,
      refreshForBoardId: wantedBoardId,
      refreshBypassesActionQueue: bypassesActionQueue,
    } = state.boardSync
    if (storedBoardId === null) return
    // The fetch was asked for by a save of another board
    if (wantedBoardId !== null && wantedBoardId !== storedBoardId) return

    dispatch(boardRefreshSent())
    const requestId = store.getState().boardSync.sentRefreshRequestId
    if (requestId === null) return

    void applyFetchedBoard({
      boardId: storedBoardId,
      requestId,
      bypassesActionQueue,
      isStillMounted: () => isMountedRef.current,
      dispatch,
      getState: store.getState,
      onAppliedDetails,
    })
  }, [
    isRefreshDue,
    isOnline,
    refreshForBoardId,
    hydratedBoardId,
    dispatch,
    store,
    onAppliedDetails,
  ])

  // Say why the board is not reloading for as long as that is the case: the
  // notice stays up while offline, including while a save is still pending,
  // and goes away with the connection back or on leaving the board. A fetch
  // wanted for another board is not this one. A save that starts must not
  // take the notice down: the fetch waits for that save, and the user is
  // still offline.
  useEffect(() => {
    const isThisBoardWanted =
      refreshForBoardId === null || refreshForBoardId === boardId
    if (!isRefreshWanted || isOnline || !isThisBoardWanted) return

    toast.warning("You're offline", {
      id: OFFLINE_REFRESH_TOAST_ID,
      description: 'The board reloads when the connection is back.',
      duration: Infinity,
      closeButton: true,
    })
    return (): void => {
      toast.dismiss(OFFLINE_REFRESH_TOAST_ID)
    }
  }, [isRefreshWanted, isOnline, refreshForBoardId, boardId])
}

/**
 * Reads the board and puts the answer in the store when it is still the
 * fetch in flight.
 *
 * Called by {@link useBoardServerSync} after it has marked the fetch sent.
 * A Server Action stays behind writes that were already sent, which is what
 * a column edit or an added repository needs. The fetch after a write that
 * got no answer uses the route, which does not wait behind that write. The
 * read is given 15 seconds. When it brings no answer, or the page that sent
 * it is gone, the in-flight mark is cleared. A late answer is then dropped.
 *
 * @param request.boardId - Board to read.
 * @param request.requestId - Id this fetch was given. An answer for another id is dropped.
 * @param request.bypassesActionQueue - Read through the route instead of a Server Action.
 * @param request.isStillMounted - Whether the instance that sent the fetch is still on the page.
 * @param request.dispatch - Dispatch of the store that holds the board.
 * @param request.getState - Reads that store.
 * @param request.onAppliedDetails - Receives the name, subtitle, settings, comments and v1 plans when the fetch is applied.
 */
async function applyFetchedBoard(request: {
  boardId: BoardId
  requestId: number
  bypassesActionQueue: boolean
  isStillMounted: () => boolean
  dispatch: AppDispatch
  getState: () => RootState
  onAppliedDetails?: (details: FetchedBoardDetails) => void
}): Promise<void> {
  const {
    boardId,
    requestId,
    bypassesActionQueue,
    isStillMounted,
    dispatch,
    getState,
    onAppliedDetails,
  } = request
  const outcome = await settleWithin(
    bypassesActionQueue ? fetchBoardBundle(boardId) : getBoardBundle(boardId),
    SERVER_ANSWER_TIME_LIMIT_MS,
  )
  // The page that sent this read is gone. Clear its mark and do not toast:
  // leaving is not a failure. A newer read already has a different id.
  if (!isStillMounted()) {
    if (getState().boardSync.sentRefreshRequestId === requestId) {
      dispatch(boardRefreshFailed(requestId))
    }
    return
  }
  if (!isCurrentFetch(isStillMounted, getState, requestId)) return
  if (outcome.status === 'overdue') {
    // A refresh asked for while this read was in flight must still go out.
    // boardRefreshFailed would drop that ask.
    if (anotherReadIsAlreadyWaiting(dispatch, getState, boardId, true)) return
    dispatch(boardRefreshFailed(requestId))
    // A Server Action read is still in that queue, so the retry must not be
    // one. A route read that already left the queue must not re-enter it.
    offerAnotherBoardRead(dispatch, getState, boardId, true)
    return
  }
  if (outcome.status === 'failed') {
    if (anotherReadIsAlreadyWaiting(dispatch, getState, boardId, false)) return
    dispatch(boardRefreshFailed(requestId))
    // This page's build no longer has the action. Trying it again fails the same way.
    if (isStalePageAction(outcome.error)) {
      toast.error(PAGE_OUT_OF_DATE_MESSAGE, {
        id: FAILED_REFRESH_TOAST_ID,
        action: { label: 'Reload page', onClick: () => reloadPage() },
      })
      return
    }
    Sentry.captureException(outcome.error, {
      tags: { action: 'getBoardBundle' },
    })
    offerAnotherBoardRead(dispatch, getState, boardId, bypassesActionQueue)
    return
  }
  const bundle = outcome.answer
  if (!bundle) {
    // No session, or the board is gone. Reading it again answers the same way.
    dispatch(boardRefreshFailed(requestId))
    toast.error('The board could not be reloaded', {
      id: FAILED_REFRESH_TOAST_ID,
      action: { label: 'Reload page', onClick: () => reloadPage() },
    })
    return
  }
  // The board changed while this was on its way: keep the screen and fetch once more
  if (!selectMayApplyServerSnapshot(getState(), boardId)) {
    dispatch(boardRefreshRequested({ boardId, invalidateInFlight: true }))
    return
  }
  dispatch(setStatusLists(bundle.statusLists))
  dispatch(setRepoCards(bundle.repoCards))
  dispatch(serverSnapshotApplied(boardId))
  // The columns and cards are in the store. The name, the settings, the
  // comments, the v1 plans and the website links stay in the hooks.
  onAppliedDetails?.({
    boardId,
    name: bundle.board.name,
    subtitle: bundle.board.subtitle,
    settings: bundle.board.settings,
    comments: bundle.comments,
    v1Plans: bundle.v1Plans,
    websiteLinks: bundle.websiteLinks,
  })
}

/**
 * Shows the failure a user can retry, for a read that threw or brought no
 * answer in time. One function so those two endings cannot grow different
 * notices.
 *
 * @param dispatch - Dispatch of the store that holds the board.
 * @param getState - Reads that store, so Try again does nothing once another
 *   board is on screen.
 * @param boardId - Board the failed read was for.
 * @param bypassesActionQueue - The retry uses the route. An overdue Server
 *   Action passes true, because that action is still in the queue. A thrown
 *   action passes the flag it was sent with, because it has finished.
 */
function offerAnotherBoardRead(
  dispatch: AppDispatch,
  getState: () => RootState,
  boardId: BoardId,
  bypassesActionQueue: boolean,
): void {
  toast.error('The board could not be reloaded', {
    id: FAILED_REFRESH_TOAST_ID,
    // Four seconds is too short to reach Try again after a 15 second wait.
    duration: TOAST_WITH_ACTION_DURATION_MS,
    closeButton: true,
    action: {
      label: 'Try again',
      onClick: () => {
        // The toast outlives the board it belongs to. A click then would
        // leave the route-read flag set for whichever board is open.
        if (getState().boardSync.hydratedBoardId !== boardId) return
        // A route read timed out while a write still has no answer. Trying
        // again through a Server Action would wait behind that write.
        dispatch(
          boardRefreshRequested({
            boardId,
            ...(bypassesActionQueue ? { bypassActionQueue: true } : {}),
          }),
        )
      },
    },
  })
}

/**
 * Lets a refresh that was asked for during this read go out.
 *
 * {@link boardRefreshFailed} clears that ask. Used when the read is given
 * up while the page is still open and something already asked for the board.
 *
 * @param dispatch - Dispatch of the store that holds the board.
 * @param getState - Reads that store.
 * @param boardId - Board this read was for. A refresh for another board is
 *   not this read's retry.
 * @param forceRoute - The waiting refresh for this board must use the route.
 *   A read that is still in the Server Action queue passes true.
 * @returns Whether a refresh for this board was already waiting.
 */
function anotherReadIsAlreadyWaiting(
  dispatch: AppDispatch,
  getState: () => RootState,
  boardId: BoardId,
  forceRoute: boolean,
): boolean {
  const sync = getState().boardSync
  if (!sync.isRefreshWanted) return false
  const forThisBoard =
    sync.refreshForBoardId === null || sync.refreshForBoardId === boardId
  // The next read must not line up behind the one that just ran out of time.
  if (forThisBoard && forceRoute) {
    dispatch(boardRefreshRequested({ boardId, bypassActionQueue: true }))
  }
  // Releasing the mark must not drop a refresh that is for another board.
  // boardRefreshFailed would, and the id no longer matches after this.
  dispatch(serverSnapshotSkipped())
  return forThisBoard
}

/**
 * Tells a fetch's answer from one that arrived after the board was left.
 *
 * @param isStillMounted - Whether the instance that sent the fetch is still mounted.
 * @param getState - Reads the store.
 * @param requestId - Id the answer belongs to.
 * @returns Whether this answer may change the board on screen.
 */
function isCurrentFetch(
  isStillMounted: () => boolean,
  getState: () => RootState,
  requestId: number,
): boolean {
  return (
    isStillMounted() && getState().boardSync.sentRefreshRequestId === requestId
  )
}
