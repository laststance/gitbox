/**
 * Board Sync Slice
 *
 * Bookkeeping that stops data fetched again from the server from replacing
 * what the user did on the board in the meantime. A fetch started before a
 * drag was saved comes back without that drag; putting it in the store would
 * move the card back on screen while the database holds the new place.
 *
 * Not persisted: every value describes requests of the current page load.
 */

import type { Dispatch, PayloadAction } from '@reduxjs/toolkit'
import { createSlice, isAnyOf } from '@reduxjs/toolkit'

import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import type { RepoCardForRedux, StatusListDomain } from '@/lib/models/domain'
import type { BoardId, RepoCardId } from '@/lib/types/brands'

import {
  addRepoCards,
  applyRefreshedRepoCards,
  removeRepoCard,
  removeStatusListWithCards,
  setRepoCards,
  setStatusLists,
} from './boardSlice'

/** Shape of the `state.boardSync` Redux slice. */
interface BoardSyncState {
  /**
   * Board writes sent to the server that have neither settled nor waited
   * longer than {@link SERVER_ANSWER_TIME_LIMIT_MS} for their answer.
   */
  pendingWriteCount: number
  /**
   * Goes up on every change to the cards or columns in the store, and with
   * every write passed to {@link trackBoardWrite}. Board data read before it
   * went up may lack that change, so it is not shown.
   */
  contentRevision: number
  /**
   * `contentRevision` when the last server snapshot was written into the
   * store, or `null` before that. Page data is current only while both match:
   * a page sent before a drag was saved is not written over the drag.
   */
  appliedContentRevision: number | null
  /**
   * `contentRevision` when the fetch in flight was sent, or `null` when no
   * fetch is in flight. The fetched data is current only while both match.
   */
  sentRefreshRevision: number | null
  /** The board has to be fetched again and that fetch has not been sent yet. */
  isRefreshWanted: boolean
  /**
   * Board the wanted fetch is for, or `null` before one was asked for.
   * A save of one board can fail after another board is open; the fetch is
   * for the board that was saved, and the board on screen is left alone.
   */
  refreshForBoardId: BoardId | null
  /**
   * The wanted fetch has to go out while a write is still unanswered, so it
   * cannot be a Server Action: those wait behind the write. {@link useBoardServerSync}
   * reads `GET /api/boards/[id]` instead.
   */
  refreshBypassesActionQueue: boolean
  /** How many fetches this page has sent. The next one gets the next number. */
  refreshRequestSerial: number
  /**
   * Id of the fetch in flight, or `null` when none is. An answer whose id is
   * no longer this one is dropped: the board was left and opened again, or a
   * newer fetch was sent.
   */
  sentRefreshRequestId: number | null
  /**
   * Board whose server data the store holds, or `null` before any board was
   * opened. Kept here and not in a component because the store outlives the
   * board page: to a page that is mounted again (the board was left and
   * opened again) every copy would look like the first data of a board.
   */
  hydratedBoardId: BoardId | null
}

/**
 * Dispatch of the store that holds the board.
 *
 * A write reads the board on screen through a thunk, so the dispatch has to
 * run one. Every caller passes the store's dispatch.
 */
type BoardDispatch = Dispatch & {
  (
    read: (
      dispatch: Dispatch,
      getState: () => { boardSync: BoardSyncState },
    ) => void,
  ): void
}

/** Which board to fetch, and whether that fetch must not wait behind a write. */
interface BoardRefreshRequest {
  /** Board the fetch is for. Left out, the board on screen is used. */
  boardId?: BoardId
  /**
   * `true` when a write got no answer in time and the fetch has to go out
   * while that write is still unanswered.
   */
  bypassActionQueue?: boolean
  /**
   * `true` when the answer of a fetch already sent must not be shown. A write
   * that answers after the time limit uses this: the fetch sent at the limit
   * may have read the board before that write landed. So does data that
   * arrived too old, because the board changed while it was on its way.
   */
  invalidateInFlight?: boolean
}

const initialState: BoardSyncState = {
  pendingWriteCount: 0,
  contentRevision: 0,
  appliedContentRevision: null,
  sentRefreshRevision: null,
  isRefreshWanted: false,
  refreshForBoardId: null,
  refreshBypassesActionQueue: false,
  refreshRequestSerial: 0,
  sentRefreshRequestId: null,
  hydratedBoardId: null,
}

export const boardSyncSlice = createSlice({
  name: 'boardSync',
  initialState,
  reducers: {
    /**
     * A board write went to the server. Dispatched by {@link trackBoardWrite}.
     *
     * A fetch sent before it may not contain it, whenever that fetch answers.
     * No fetch is sent while a write is pending, so moving the revision here
     * makes every fetch that is applied newer than every write of this tab.
     * The comments and the v1 plans need this: a change of theirs moves
     * nothing else in the store.
     */
    boardWriteStarted: (state) => {
      state.pendingWriteCount += 1
      state.contentRevision += 1
    },
    /**
     * That write was saved or refused, or got no answer within the time
     * limit. Dispatched by {@link trackBoardWrite}.
     */
    boardWriteSettled: (state) => {
      state.pendingWriteCount = Math.max(0, state.pendingWriteCount - 1)
    },
    /**
     * The store can no longer be trusted to match the database, so the board
     * has to be fetched again. {@link useBoardServerSync} sends the fetch once
     * no write is pending. While the board on screen waits for a fetch, an ask
     * for another board is dropped.
     *
     * @param action.payload.boardId - Board the fetch is for. Left out, the
     *   board on screen is used.
     * @param action.payload.bypassActionQueue - The fetch must not wait behind
     *   a write that is still unanswered.
     * @param action.payload.invalidateInFlight - Drops the fetch on its way for
     *   that board: its data is, or would arrive, too old to use.
     */
    boardRefreshRequested: {
      reducer(state, action: PayloadAction<BoardRefreshRequest>) {
        const nextBoardId =
          action.payload.boardId !== undefined
            ? action.payload.boardId
            : state.hydratedBoardId
        const isForScreen = nextBoardId === state.hydratedBoardId
        // A save of a board that was left must not take the fetch from the
        // board on screen. The board that was left is read when it is opened
        // again.
        if (
          !isForScreen &&
          state.isRefreshWanted &&
          state.refreshForBoardId === state.hydratedBoardId
        ) {
          // A Server Action would wait behind that unanswered save, whichever
          // board it reads
          if (action.payload.bypassActionQueue === true) {
            state.refreshBypassesActionQueue = true
          }
          return
        }
        const targetChanged =
          state.refreshForBoardId !== null &&
          nextBoardId !== state.refreshForBoardId
        state.isRefreshWanted = true
        state.refreshForBoardId = nextBoardId
        // The fetch on its way is of the board on screen
        if (action.payload.invalidateInFlight && isForScreen) {
          state.sentRefreshRevision = null
          state.sentRefreshRequestId = null
        }
        // A route read that has not been sent stays on the route when a later
        // ask for the same board does not name it. A different board does not
        // inherit that flag. The effect reads the flag once, when it sends.
        if (action.payload.bypassActionQueue === true) {
          state.refreshBypassesActionQueue = true
        } else if (targetChanged) {
          state.refreshBypassesActionQueue = false
        }
      },
      prepare(request?: BoardRefreshRequest) {
        return { payload: request ?? {} }
      },
    },
    /** The fetch went out; remember what the board looked like at that moment. */
    boardRefreshSent: (state) => {
      state.isRefreshWanted = false
      state.refreshBypassesActionQueue = false
      state.sentRefreshRevision = state.contentRevision
      state.refreshRequestSerial += 1
      state.sentRefreshRequestId = state.refreshRequestSerial
    },
    /**
     * The fetch failed, so it is no longer in flight. A retry asks for the
     * board again. An answer for a fetch that was already given up on is
     * ignored. The route-read flag is cleared with the mark: a later refresh
     * uses the route only when it asks to.
     *
     * @param action.payload - Id of the fetch that failed.
     */
    boardRefreshFailed: (state, action: PayloadAction<number>) => {
      if (state.sentRefreshRequestId !== action.payload) return
      state.sentRefreshRequestId = null
      state.sentRefreshRevision = null
      state.isRefreshWanted = false
      state.refreshBypassesActionQueue = false
    },
    /**
     * Server data of this board went into the store, so no fetch is in flight
     * any more.
     *
     * Pending writes are counted for the whole app, not per board. Data shown
     * for another board while a save is pending may therefore be that save's
     * own board, read before the save landed (drag, open another board, come
     * back). It is shown, and the board is fetched once more when the save
     * has settled. The price is one fetch too many for a board opened while
     * a save of another board was pending.
     *
     * A fetch wanted for a different board is left wanted: a save of that
     * board failed after this one was opened, and this one is not fetched
     * in its place.
     *
     * @param action.payload - The {@link BoardId} the data belongs to.
     */
    serverSnapshotApplied: (state, action: PayloadAction<BoardId>) => {
      if (state.hydratedBoardId !== action.payload) {
        if (state.pendingWriteCount > 0) {
          // This page may have been read before the save landed. The route
          // flag belonged to the board just left, and this refresh is now
          // for the board being opened.
          state.refreshBypassesActionQueue = false
          state.isRefreshWanted = true
          state.refreshForBoardId = action.payload
        } else if (state.refreshForBoardId === action.payload) {
          state.isRefreshWanted = true
        } else if (state.refreshForBoardId === null) {
          state.isRefreshWanted = false
        }
      }
      state.hydratedBoardId = action.payload
      state.sentRefreshRevision = null
      state.sentRefreshRequestId = null
      // The cards just written are the revision to beat. A later drag moves
      // contentRevision, and the page Back restores is then too old.
      state.appliedContentRevision = state.contentRevision
    },
    /**
     * The fetch on its way was given up while another one is already wanted,
     * for this board or for one that was left. Its mark goes, and the wanted
     * fetch keeps its board.
     */
    serverSnapshotSkipped: (state) => {
      state.sentRefreshRevision = null
      state.sentRefreshRequestId = null
      state.isRefreshWanted = true
    },
  },
  extraReducers: (builder) => {
    // Every change to the cards or columns makes a fetch in flight out of
    // date. A reducer added to boardSlice that changes either one has to be
    // listed here too, or a stale fetch could replace what it wrote.
    builder.addMatcher(
      isAnyOf(
        setStatusLists,
        setRepoCards,
        addRepoCards,
        removeRepoCard,
        applyRefreshedRepoCards,
        removeStatusListWithCards,
      ),
      (state) => {
        state.contentRevision += 1
      },
    )
  },
})

// Not exported: only trackBoardWrite may count a write in and out, so every
// start is paired with exactly one end.
const { boardWriteStarted, boardWriteSettled } = boardSyncSlice.actions

export const {
  boardRefreshRequested,
  boardRefreshSent,
  boardRefreshFailed,
  serverSnapshotApplied,
  serverSnapshotSkipped,
} = boardSyncSlice.actions

export default boardSyncSlice.reducer

/**
 * Board on screen when a write starts.
 *
 * The failure of that write can be handled after another board was opened, and
 * the fetch has to be of the board that was written. Called by
 * {@link trackBoardWrite} at the start of the write. The dispatch is the
 * store's, which runs a thunk.
 *
 * @param dispatch - Dispatch of the store that holds the board.
 * @returns The hydrated board id, or `null` before any board was opened.
 */
function readHydratedBoardId(dispatch: BoardDispatch): BoardId | null {
  let boardId: BoardId | null = null
  dispatch(
    (
      _dispatch: Dispatch,
      getState: () => { boardSync: BoardSyncState },
    ): void => {
      boardId = getState().boardSync.hydratedBoardId
    },
  )
  return boardId
}

/**
 * Counts a board write as pending until the server answers, for
 * {@link SERVER_ANSWER_TIME_LIMIT_MS} at most.
 * Exists so data fetched from the server is never put in the store while a
 * save is still on its way, and never when it was read before the save was
 * sent: that data may not contain the save. Called by {@link useKanbanDnD},
 * {@link useKanbanUndo}, {@link useOptimisticCardAction},
 * {@link useCommentState}, {@link useV1PlanState} and
 * {@link MoveToAnotherBoardDialog} around every server action they send.
 *
 * The count has an end because a request can go without an answer: counted
 * for good, it would keep the board from ever being fetched again. At the
 * limit nobody knows whether the write was saved, while the board may show
 * it as done, so the board is fetched again and `onOverdue` is called. A
 * write whose answer arrives after the limit asks for one more fetch, since
 * the one sent at the limit may have read the board without it.
 *
 * @param dispatch - Dispatch of the store that holds the board.
 * @param write - The server action call, already started.
 * @param onOverdue - Called once when the limit passes without an answer:
 *   the place to tell the user. Not called for a write answered in time.
 * @returns The same result or rejection as `write`, however late it comes.
 * @example
 * dispatch(setRepoCards(cardsAfterDrag))
 * await trackBoardWrite(dispatch, updateRepoCardPosition(cardId, statusId, order), () =>
 *   reportUnconfirmedBoardSave('syncCardPosition'),
 * )
 */
export async function trackBoardWrite<WriteResult>(
  dispatch: BoardDispatch,
  write: Promise<WriteResult>,
  onOverdue?: () => void,
): Promise<WriteResult> {
  dispatch(boardWriteStarted())
  // The board on screen when the write started. A failure after another board
  // was opened still asks for this one.
  const boardId = readHydratedBoardId(dispatch)

  let isCounted = true
  const countOut = (): void => {
    isCounted = false
    dispatch(boardWriteSettled())
  }
  const timeLimit = setTimeout(() => {
    countOut()
    // No answer in time: what the board shows may not be what was saved.
    // The write is still in the Server Action queue, so this fetch must not
    // be one: it would wait behind the write.
    dispatch(
      boardRefreshRequested({
        ...(boardId !== null ? { boardId } : {}),
        bypassActionQueue: true,
      }),
    )
    onOverdue?.()
  }, SERVER_ANSWER_TIME_LIMIT_MS)

  try {
    return await write
  } finally {
    clearTimeout(timeLimit)
    if (isCounted) {
      countOut()
    } else {
      // Answered after the limit: the fetch sent then may lack this write,
      // so its answer is dropped and the board is read once more.
      dispatch(
        boardRefreshRequested({
          ...(boardId !== null ? { boardId } : {}),
          invalidateInFlight: true,
        }),
      )
    }
  }
}

/**
 * Takes a card out of the store after it was moved to another board, unless
 * the store holds a different board by now. The answer of a slow move can
 * arrive after the user opened another board, the destination for one;
 * removing the id then would take the card off the board it was just moved
 * to. Dispatched by {@link BoardPageClient} when
 * {@link MoveToAnotherBoardDialog} reports a finished move.
 *
 * @param sourceBoardId - Board the card was moved away from.
 * @param cardId - The moved card.
 * @returns A thunk that removes the card only while the store still holds
 * the source board.
 * @example
 * dispatch(removeMovedRepoCard(toBoardId('board-1'), toRepoCardId('card-1')))
 */
export const removeMovedRepoCard =
  (sourceBoardId: BoardId, cardId: RepoCardId) =>
  (dispatch: Dispatch, getState: () => { boardSync: BoardSyncState }): void => {
    // Another board is in the store: its cards are not this move's to change
    if (getState().boardSync.hydratedBoardId !== sourceBoardId) return
    dispatch(removeRepoCard(cardId))
  }

/**
 * Puts the previous cards back only while the store still holds the array
 * the failed write dispatched. Called by {@link useKanbanDnD},
 * {@link useKanbanUndo} and {@link useOptimisticCardAction} after a refused
 * or thrown save. Lives next to {@link trackBoardWrite} so the rollback does
 * not need a React hook.
 *
 * Any other array means the board changed in the meantime or another board
 * is open; {@link boardRefreshRequested} then asks {@link useBoardServerSync}
 * for a fresh copy of the board that was written.
 *
 * @param optimisticCards - The exact array the failed write dispatched.
 * @param previousCards - The array the store held before that write.
 * @returns `'restored'` when `previousCards` is back in the store;
 *   `'reload-requested'` when the snapshot was stale and a fetch was asked for.
 * @example
 * dispatch(setRepoCards(cardsAfterDrag))
 * try {
 *   await trackBoardWrite(dispatch, updateRepoCardPosition(cardId, statusId, order))
 * } catch {
 *   reportThrownBoardSave(
 *     dispatch,
 *     'Failed to move card',
 *     dispatch(rollbackRepoCards(cardsAfterDrag, cardsBeforeDrag)),
 *   )
 * }
 */
export const rollbackRepoCards =
  (optimisticCards: RepoCardForRedux[], previousCards: RepoCardForRedux[]) =>
  (
    dispatch: Dispatch,
    getState: () => { board: { repoCards: RepoCardForRedux[] } },
  ): 'restored' | 'reload-requested' => {
    // Still the cards the failed write put on screen: put the old ones back
    if (getState().board.repoCards === optimisticCards) {
      dispatch(setRepoCards(previousCards))
      return 'restored'
    }
    // The board moved on: the snapshot is stale, so ask the server.
    // The board id is the one that was written, which may no longer be on screen.
    dispatch(
      boardRefreshRequested(boardOfCards(optimisticCards, previousCards)),
    )
    return 'reload-requested'
  }

/**
 * Puts the previous columns back only while the store still holds the array
 * the failed write dispatched. Called by {@link useKanbanDnD} and
 * {@link useKanbanUndo} after a refused or thrown column save.
 *
 * @param optimisticStatusLists - The exact array the failed write dispatched.
 * @param previousStatusLists - The array the store held before that write.
 * @returns `'restored'` when `previousStatusLists` is back in the store;
 *   `'reload-requested'` when the snapshot was stale and a fetch was asked for.
 * @example
 * dispatch(
 *   rollbackStatusLists(columnsAfterDrag, columnsBeforeDrag),
 * )
 */
export const rollbackStatusLists =
  (
    optimisticStatusLists: StatusListDomain[],
    previousStatusLists: StatusListDomain[],
  ) =>
  (
    dispatch: Dispatch,
    getState: () => { board: { statusLists: StatusListDomain[] } },
  ): 'restored' | 'reload-requested' => {
    // Still the columns the failed write put on screen: put the old ones back
    if (getState().board.statusLists === optimisticStatusLists) {
      dispatch(setStatusLists(previousStatusLists))
      return 'restored'
    }
    // The board moved on: the snapshot is stale, so ask the server
    dispatch(
      boardRefreshRequested(
        boardOfColumns(optimisticStatusLists, previousStatusLists),
      ),
    )
    return 'reload-requested'
  }

/**
 * Board a failed card write belongs to.
 *
 * Called by {@link rollbackRepoCards} when the cards on screen are no longer
 * the ones that write put there. An empty list has no board, and the fetch
 * is then of the board on screen.
 *
 * @param optimisticCards - Cards the failed write put on screen.
 * @param previousCards - Cards the store held before that write.
 * @returns The request for that board, or nothing when neither list has a card.
 */
function boardOfCards(
  optimisticCards: RepoCardForRedux[],
  previousCards: RepoCardForRedux[],
): { boardId: RepoCardForRedux['boardId'] } | undefined {
  const boardId = optimisticCards[0]?.boardId ?? previousCards[0]?.boardId
  return boardId !== undefined ? { boardId } : undefined
}

/**
 * Board a failed column write belongs to.
 *
 * Called by {@link rollbackStatusLists} when the columns on screen are no
 * longer the ones that write put there.
 *
 * @param optimisticColumns - Columns the failed write put on screen.
 * @param previousColumns - Columns the store held before that write.
 * @returns The request for that board, or nothing when neither list has a column.
 */
function boardOfColumns(
  optimisticColumns: StatusListDomain[],
  previousColumns: StatusListDomain[],
): { boardId: StatusListDomain['boardId'] } | undefined {
  const boardId = optimisticColumns[0]?.boardId ?? previousColumns[0]?.boardId
  return boardId !== undefined ? { boardId } : undefined
}

// Selectors

/**
 * Tells whether the board should be fetched again right now. Called by
 * {@link useBoardServerSync}, which sends the fetch when this turns `true`.
 *
 * @param state - Root state holding the `boardSync` slice.
 * @returns
 * - `true` when a fetch is wanted, no save is pending and no fetch is in flight
 * - `false` otherwise: nothing asked for a fetch, or it has to wait for a save
 *   or for the answer to the fetch already sent
 * @example
 * // A failed save asked for a fresh copy while another save is still pending
 * selectIsBoardRefreshDue(state) // => false, until that save settles
 */
export const selectIsBoardRefreshDue = (state: {
  boardSync: BoardSyncState
}): boolean =>
  state.boardSync.isRefreshWanted &&
  state.boardSync.pendingWriteCount === 0 &&
  state.boardSync.sentRefreshRevision === null

/**
 * Tells whether server data that just arrived for a board may replace the
 * cards and columns in the store. Called by {@link useBoardServerSync} every
 * time the page hands it new data.
 *
 * @param state - Root state holding the `boardSync` slice.
 * @param boardId - Board the arriving data belongs to.
 * @returns
 * - `true` when the store holds another board (or none): the data is shown,
 *   whatever is pending, because the screen has nothing else to show
 * - `false` while a save is pending and the store holds this board: the data
 *   may not contain that save
 * - for the answer to a fetch this app sent: `true` only when the board did
 *   not change while the fetch was on its way
 * - `true` for page data only when nothing was changed or saved here since
 *   the last snapshot. A finished drag makes this `false`: the page may have
 *   been read before it.
 * @example
 * // A drag is still saving when the board's data arrives again
 * selectMayApplyServerSnapshot(state, boardId) // => false
 */
export const selectMayApplyServerSnapshot = (
  state: { boardSync: BoardSyncState },
  boardId: BoardId,
): boolean => {
  const {
    pendingWriteCount,
    contentRevision,
    appliedContentRevision,
    sentRefreshRevision,
    hydratedBoardId,
  } = state.boardSync

  // Another board (or the first one of this page load): nothing to protect
  if (hydratedBoardId !== boardId) return true
  // A save is on its way: this data may have been read before it landed
  if (pendingWriteCount > 0) return false
  // The answer to a fetch sent from here: stale if the board changed since
  if (sentRefreshRevision !== null) {
    return sentRefreshRevision === contentRevision
  }
  // Page data. The store already holds this board. Apply it only when
  // nothing here was changed or saved since the last snapshot.
  return appliedContentRevision === contentRevision
}

/**
 * Board whose cards the store holds, or `null` before any board was opened.
 *
 * Called by {@link useRevealLinkedCard} so a link does not scroll to a card
 * that is still on screen from the board the user just left.
 *
 * @param state - Root state holding the `boardSync` slice.
 * @returns The hydrated board id, or `null`.
 * @example
 * selectHydratedBoardId(state) // => 'board-1' as BoardId
 */
export const selectHydratedBoardId = (state: {
  boardSync: BoardSyncState
}): BoardId | null => state.boardSync.hydratedBoardId
