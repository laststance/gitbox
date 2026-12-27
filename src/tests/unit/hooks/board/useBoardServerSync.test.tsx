/**
 * Unit Tests: when board data from the server may replace the board on screen
 *
 * The board page puts the server's cards and columns into the store, and
 * fetches them again after a failed save left the store out of step. Data
 * that was fetched before a drag was saved does not contain that drag. Putting
 * it into the store moved the card back on screen while the database kept the
 * new place, and the board stayed wrong until reload.
 *
 * Each test drives the real store. A refetch is {@link getBoardBundle}. The
 * test holds that promise and resolves it when "the server answers". Page
 * data that arrives on its own is still a re-render: that is a navigation,
 * not a refetch.
 *
 * @see src/hooks/board/useBoardServerSync.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import * as Sentry from '@sentry/nextjs'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBoardServerSync } from '@/hooks/board/useBoardServerSync'
import type { BoardBundle } from '@/lib/actions/mappers'
import type { CommentData } from '@/lib/actions/project-info-core'
import type {
  RepoCardForRedux,
  StatusListDomain,
  V1Plan,
} from '@/lib/models/domain'
import boardReducer, * as boardSliceModule from '@/lib/redux/slices/boardSlice'
import boardSyncReducer, {
  boardRefreshRequested,
  trackBoardWrite,
} from '@/lib/redux/slices/boardSyncSlice'
import {
  toBoardId,
  toRepoCardId,
  toStatusListId,
  type BoardId,
} from '@/lib/types/brands'
import type { FetchedBoardDetails } from '@/lib/utils/adopt-fetched-board-details'

const { readBoard, readBoardOutsideTheQueue } = vi.hoisted(() => ({
  readBoard: vi.fn(),
  readBoardOutsideTheQueue: vi.fn(),
}))

vi.mock('@/lib/actions/board-data', () => ({
  getBoardBundle: readBoard,
}))

vi.mock('@/lib/fetch-board-bundle', () => ({
  fetchBoardBundle: readBoardOutsideTheQueue,
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}))

/** A refetch the test answers on demand. */
interface HeldFetch {
  /** Resolves the refetch with a bundle, or `null` when the board is gone. */
  resolve: (bundle: BoardBundle | null) => void
  /** Rejects the refetch. */
  reject: (error: unknown) => void
}

/** Refetches that have been sent and not answered, oldest first. */
const heldFetches: HeldFetch[] = []

/**
 * Holds a refetch until the test answers it.
 *
 * @returns A promise that settles when {@link answerFetch} or {@link failFetch} runs.
 */
async function holdFetch(): Promise<BoardBundle | null> {
  return new Promise((resolve, reject) => {
    heldFetches.push({ resolve, reject })
  })
}

/**
 * Answers the oldest refetch that is still waiting.
 *
 * @param page - Columns and cards the answer carries.
 * @param details - Name, subtitle, settings, comments and v1 plans the answer carries.
 */
function answerFetch(page: PageData, details?: FetchDetails): void {
  const held = heldFetches.shift()
  if (held === undefined) throw new Error('No board fetch is waiting')
  held.resolve({
    board: {
      id: page.boardId,
      name: details?.name ?? 'Test Board',
      subtitle: details?.subtitle ?? null,
      settings: details?.settings ?? null,
    },
    statusLists: page.statusLists,
    repoCards: page.repoCards,
    comments: details?.comments ?? {},
    v1Plans: details?.v1Plans ?? {},
  } as unknown as BoardBundle)
}

/**
 * Answers the oldest refetch with no board to show.
 */
function answerThatTheBoardIsGone(): void {
  const held = heldFetches.shift()
  if (held === undefined) throw new Error('No board fetch is waiting')
  held.resolve(null)
}

/**
 * Fails the oldest refetch that is still waiting.
 *
 * @param error - What the read rejects with.
 */
function failFetch(error: unknown): void {
  const held = heldFetches.shift()
  if (held === undefined) throw new Error('No board fetch is waiting')
  held.reject(error)
}

/** The page data of one board: what the server component hands the client. */
interface PageData {
  boardId: BoardId
  statusLists: StatusListDomain[]
  repoCards: RepoCardForRedux[]
  /** Receives the name and the comments when a refetch is applied. */
  onAppliedDetails?: (details: FetchedBoardDetails) => void
}

/** Name, subtitle, settings, comments and v1 plans carried by one answered refetch. */
interface FetchDetails {
  name: string
  subtitle: string | null
  settings: unknown
  comments: Record<string, CommentData>
  v1Plans: Record<string, V1Plan | null>
}

/** A card for `laststance/gitbox` in the given column of the given board. */
function makeCard(statusId: string, boardId = 'board-1'): RepoCardForRedux {
  return {
    id: toRepoCardId('card-1'),
    title: 'laststance/gitbox',
    statusId: toStatusListId(statusId),
    boardId: toBoardId(boardId),
    repoOwner: 'laststance',
    repoName: 'gitbox',
    order: 0,
    meta: {},
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

/** The "To Do" and "Done" columns of the given board. */
function makeColumns(boardId = 'board-1'): StatusListDomain[] {
  return [
    {
      id: toStatusListId('status-todo'),
      title: 'To Do',
      color: '#6B7280',
      gridRow: 0,
      gridCol: 0,
      boardId: toBoardId(boardId),
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: toStatusListId('status-done'),
      title: 'Done',
      color: '#6B7280',
      gridRow: 0,
      gridCol: 1,
      boardId: toBoardId(boardId),
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ]
}

/** Page data of board-1 with its one card in the given column. */
function makePageData(cardStatusId: string): PageData {
  return {
    boardId: toBoardId('board-1'),
    statusLists: makeColumns(),
    repoCards: [makeCard(cardStatusId)],
  }
}

/** An empty app store, and the provider that hands it to the hook. */
function createAppStore() {
  const store = configureStore({
    reducer: { board: boardReducer, boardSync: boardSyncReducer },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return { store, wrapper }
}

/** A save the test finishes on demand, so the server can answer while it is pending. */
function holdSaveOpen(): {
  finishSave: () => void
  pendingSave: Promise<void>
} {
  let finishSave = (): void => undefined
  const pendingSave = new Promise<void>((resolve) => {
    finishSave = resolve
  })
  return { finishSave, pendingSave }
}

/**
 * Leave the board as a navigation does: the page is gone for longer than the
 * task that took it down.
 */
async function leavePage(unmount: () => void): Promise<void> {
  await act(async () => unmount())
}

/** Make the browser report that it is online or offline, and announce the change. */
function setBrowserOnline(isOnline: boolean): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline)
  window.dispatchEvent(new Event(isOnline ? 'online' : 'offline'))
}

describe('board data from the server', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    heldFetches.length = 0
    readBoard.mockImplementation(holdFetch)
    readBoardOutsideTheQueue.mockImplementation(holdFetch)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  test('shows the cards and columns the server sent when the board opens', () => {
    // Arrange
    const { store, wrapper } = createAppStore()

    // Act
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(store.getState().board.statusLists).toEqual(makeColumns())
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('shows the server copy of the board after a fetch that nothing interrupted', async () => {
    // Arrange: the board is open and a failed save asks for a fresh copy
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the server answers with the card in Done
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  // Value: protects=a refetch shows the name, subtitle, settings and comments it read (TODOS.md board settings refetch); fails_when=the page is told only about the columns and cards; why_new=those four used to be dropped; seam=none; no_claim=the header rendering (useBoardSettings.test.ts)
  test('hands the fetched name, subtitle, settings, comments and v1 plans to the page', async () => {
    // Arrange
    const onAppliedDetails = vi.fn()
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: { ...makePageData('status-todo'), onAppliedDetails },
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act
    await act(async () => {
      answerFetch(makePageData('status-done'), {
        name: 'Renamed elsewhere',
        subtitle: 'from the other tab',
        settings: { showSubtitle: false },
        comments: {
          'card-1': { comment: 'shipped', color: 'blue', showComment: null },
        },
        v1Plans: { 'card-1': null },
      })
    })

    // Assert
    expect(onAppliedDetails).toHaveBeenCalledTimes(1)
    expect(onAppliedDetails).toHaveBeenCalledWith({
      boardId: toBoardId('board-1'),
      name: 'Renamed elsewhere',
      subtitle: 'from the other tab',
      settings: { showSubtitle: false },
      comments: {
        'card-1': { comment: 'shipped', color: 'blue', showComment: null },
      },
      v1Plans: { 'card-1': null },
    })
  })

  // Value: protects=a name read before a drag was saved is not shown over the board (TODOS.md board settings refetch); fails_when=the dropped fetch still hands its name to the page; why_new=the name rides along with the cards, which this fetch must not replace; seam=none; no_claim=the header (useBoardSettings.test.ts)
  test('does not hand over a name read before a drag was saved', async () => {
    // Arrange: a fetch is on its way
    const onAppliedDetails = vi.fn()
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: { ...makePageData('status-todo'), onAppliedDetails },
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    // The user drags the card to Done and the save finishes at once
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })

    // Act: the earlier fetch answers with a name from before the drag
    await act(async () => {
      answerFetch(makePageData('status-todo'), {
        name: 'Read too early',
        subtitle: null,
        settings: null,
        comments: {},
        v1Plans: {},
      })
    })

    // Assert
    expect(onAppliedDetails).not.toHaveBeenCalled()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  test('keeps a card dragged while the board was being fetched, then fetches again once the drag is saved', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    // The user drags the card to Done; its save is still pending
    const { finishSave, pendingSave } = holdSaveOpen()
    let dragSave = Promise.resolve()
    act(() => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      dragSave = trackBoardWrite(store.dispatch, pendingSave)
    })

    // Act: the fetch answers with the card still in To Do
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the drag stays on screen and no second fetch races the save
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(1)

    // Act: the save lands
    await act(async () => {
      finishSave()
      await dragSave
    })

    // Assert: now the board is fetched again
    expect(readBoard).toHaveBeenCalledTimes(2)

    // Act: that fetch answers with the saved place
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that began before a drag, even when the drag is already saved when it answers', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    // The user drags the card to Done and the save finishes at once
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })

    // Act: the earlier fetch answers with the card still in To Do
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the drag stays on screen and the board is fetched once more
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that began before the columns were replaced', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    const renamedColumns = makeColumns().map((column) =>
      column.id === toStatusListId('status-done')
        ? { ...column, title: 'Shipped' }
        : column,
    )
    act(() => {
      store.dispatch(boardSliceModule.setStatusLists(renamedColumns))
    })

    // Act: the earlier fetch answers with the old column title
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the rename stays, and the board is fetched once more
    expect(store.getState().board.statusLists).toEqual(renamedColumns)
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that began before a card was added', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    const addedCard = {
      ...makeCard('status-todo'),
      id: toRepoCardId('card-2'),
      title: 'laststance/corelive',
      repoName: 'corelive',
    }
    act(() => {
      store.dispatch(boardSliceModule.addRepoCards([addedCard]))
    })

    // Act: the earlier fetch answers with only the original card
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the added card stays, and the board is fetched once more
    expect(store.getState().board.repoCards).toEqual([
      makeCard('status-todo'),
      addedCard,
    ])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that began before a card was removed', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardSliceModule.removeRepoCard(toRepoCardId('card-1')))
    })

    // Act: the earlier fetch answers with the card still on the board
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the card stays gone, and the board is fetched once more
    expect(store.getState().board.repoCards).toEqual([])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that began before a card GitHub text was refreshed', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(
        boardSliceModule.applyRefreshedRepoCards([
          {
            id: 'card-1',
            description: 'fresh from GitHub',
            meta: { stars: 3 },
          },
        ]),
      )
    })

    // Act: the earlier fetch answers with the card before the refresh
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the refreshed text stays, and the board is fetched once more
    expect(store.getState().board.repoCards[0]?.description).toBe(
      'fresh from GitHub',
    )
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('names every board action, so a new one has to be counted or the test changes', () => {
    // Arrange: the reducers that write the columns or the cards
    const boardActions: string[] = []
    for (const value of Object.values(boardSliceModule)) {
      if (
        typeof value === 'function' &&
        'type' in value &&
        typeof value.type === 'string'
      ) {
        boardActions.push(value.type)
      }
    }
    boardActions.sort()

    // Act
    // Assert: a new reducer fails here until it is added to the revision
    // matcher in boardSyncSlice, or named in this list as not writing the board
    expect(boardActions).toEqual([
      'board/addRepoCards',
      'board/applyRefreshedRepoCards',
      'board/removeRepoCard',
      'board/removeStatusListWithCards',
      'board/setRepoCards',
      'board/setStatusLists',
    ])
  })

  test('shows page data that arrives on its own while nothing is being saved', () => {
    // Arrange: the board is open with the card in To Do
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )

    // Act: new page data arrives without a fetch from here (the user came
    // back to the board), showing the card in Done
    rerender(makePageData('status-done'))

    // Assert: it is shown at once, with no extra fetch
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).not.toHaveBeenCalled()
  })

  // Value: protects=the dragged column stays and the board is read again; fails_when=the pre-drag payload is written, or no read is sent; no_claim=Playwright history
  test('keeps a saved drag when the page from before the drag is mounted again', async () => {
    // Arrange: the board is open and the drag has been saved
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    unmount()

    // Act: Back restores the page from before the drag
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Assert: the drag stays, and the board is read once
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(1)

    // Act: that read returns the saved column
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  // Back and Forward hand the page the same objects again, however often:
  // these tests mount one page data object more than once (issue #351)
  test('reads the board again when Back restores its page, also when nothing was changed here', async () => {
    // Arrange: an agent or another tab may have changed it
    const { store, wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    const readsOfTheFirstVisit = readBoard.mock.calls.length
    await leavePage(unmount)

    // Act
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(readsOfTheFirstVisit).toBe(0)
    expect(readBoard.mock.calls).toEqual([['board-1']])
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  test('keeps the board of the last read when Back restores the first page a second time, and reads again', async () => {
    // Arrange: a drag, Back, and the read that brought the board up to date
    const { store, wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const first = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    await leavePage(first.unmount)
    const second = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })
    await leavePage(second.unmount)

    // Act
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('reads the board Back leads to, not the one that was open before, and shows its saved drag', async () => {
    // Arrange: a drag on board-1, then board-2 is opened
    const { store, wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const first = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    await leavePage(first.unmount)
    const other = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      {
        wrapper,
        initialProps: {
          boardId: toBoardId('board-2'),
          statusLists: makeColumns('board-2'),
          repoCards: [makeCard('status-todo', 'board-2')],
        },
      },
    )
    await leavePage(other.unmount)

    // Act: the store has nothing of board-1, so the old page shows first
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })
    const cardsFromThePage = store.getState().board.repoCards
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(cardsFromThePage).toEqual([makeCard('status-todo')])
    expect(readBoard.mock.calls).toEqual([['board-1']])
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  test('shows the read of the second Back when the first one was left before its read answered', async () => {
    // Arrange: the read of the first Back is still on its way
    const { store, wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const first = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    await leavePage(first.unmount)
    const second = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    await leavePage(second.unmount)

    // Act
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(2)
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
  })

  // The E2E build takes the page down once while it hydrates (MSWProvider)
  test('sends no read for a page that is taken down and built again at once', async () => {
    // Arrange
    const { wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )

    // Act
    unmount()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })
    await act(async () => undefined)

    // Assert
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('reads the board on screen again when its fetch was dropped, although a board that was left asked for one last', async () => {
    // Arrange: a save on board-1 passed its limit, board-2 is being read, and
    // the late answer of board-1 asks for a read of board-1
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: {
        boardId: toBoardId('board-2'),
        statusLists: makeColumns('board-2'),
        repoCards: [makeCard('status-todo', 'board-2')],
      },
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(
        boardRefreshRequested({
          boardId: toBoardId('board-1'),
          invalidateInFlight: true,
        }),
      )
    })

    // Act: a comment is saved on board-2, then its read answers
    await act(async () => {
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert
    expect(readBoard.mock.calls).toEqual([['board-2'], ['board-2']])
  })

  test('waits for a save on its way before it reads the board of a restored page', async () => {
    // Arrange: the board is left while a comment is being saved
    const { store, wrapper } = createAppStore()
    const page = makePageData('status-todo')
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: page },
    )
    const { finishSave, pendingSave } = holdSaveOpen()
    act(() => {
      void trackBoardWrite(store.dispatch, pendingSave)
    })
    await leavePage(unmount)

    // Act
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: page,
    })
    const readsBeforeTheSaveEnds = readBoard.mock.calls.length
    await act(async () => finishSave())

    // Assert
    expect(readsBeforeTheSaveEnds).toBe(0)
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('does not hand over the v1 plans of a fetch that was sent before a step was ticked, and reads the board again', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    const onAppliedDetails = vi.fn<(details: FetchedBoardDetails) => void>()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: { ...makePageData('status-todo'), onAppliedDetails },
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the tick is saved, then the fetch answers with the plan before it
    await act(async () => {
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert
    expect(onAppliedDetails).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  // The store outlives the page: a board that is left and opened again is
  // mounted anew, so a copy fetched earlier can reach a hook instance that
  // has never seen the board before.
  test('a refreshed copy that arrives after the page was rebuilt still does not replace a card dragged meanwhile', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    // The user drags the card to Done and the save finishes at once
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })

    // Act: the page is rebuilt with the copy fetched before the drag
    unmount()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Assert: the drag stays on screen and the board is fetched once more
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('waits for a pending save before fetching the board again', async () => {
    // Arrange: a save is pending
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    const { finishSave, pendingSave } = holdSaveOpen()
    let dragSave = Promise.resolve()
    act(() => {
      dragSave = trackBoardWrite(store.dispatch, pendingSave)
    })

    // Act: a fresh copy of the board is asked for
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Assert: a fetch now could miss the pending save, so none is sent
    expect(readBoard).not.toHaveBeenCalled()

    // Act
    await act(async () => {
      finishSave()
      await dragSave
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('fetches the board again after a save that was refused', async () => {
    // Arrange: a save is pending and a fresh copy of the board is asked for
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    let refuseSave = (): void => undefined
    const refusedSave = new Promise<void>((_resolve, reject) => {
      refuseSave = (): void => reject(new Error('Save refused'))
    })
    let dragSave = Promise.resolve()
    act(() => {
      dragSave = trackBoardWrite(store.dispatch, refusedSave).catch(
        (): void => undefined,
      )
      store.dispatch(boardRefreshRequested())
    })

    // Act
    await act(async () => {
      refuseSave()
      await dragSave
    })

    // Assert: a refused save no longer holds the fetch back
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('does not fetch the board while offline, says so until the connection is back, then fetches', () => {
    // Arrange: the board is open and the browser goes offline
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      setBrowserOnline(false)
    })

    // Act: a failed save asks for a fresh copy of the board
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Assert: a notice that stays up for as long as the board cannot reload
    expect(readBoard).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith("You're offline", {
      id: 'board-refresh-offline',
      description: 'The board reloads when the connection is back.',
      duration: Infinity,
      closeButton: true,
    })
    expect(toast.dismiss).not.toHaveBeenCalled()

    // Act
    act(() => {
      setBrowserOnline(true)
    })

    // Assert: the notice is taken down and the board is fetched
    expect(toast.dismiss).toHaveBeenCalledWith('board-refresh-offline')
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('keeps the offline notice up while a save is still pending', async () => {
    // Arrange: the board cannot reload, and the notice is up
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    let finishSave = (): void => undefined
    const pendingSave = new Promise<void>((resolve) => {
      finishSave = resolve
    })
    act(() => {
      setBrowserOnline(false)
      store.dispatch(boardRefreshRequested())
    })
    vi.mocked(toast.dismiss).mockClear()

    // Act: a save starts, so the fetch has to wait
    await act(async () => {
      const saving = trackBoardWrite(store.dispatch, pendingSave)
      finishSave()
      await saving
    })

    // Assert: the notice was not taken down for the save
    expect(toast.dismiss).not.toHaveBeenCalled()
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('keeps a card dragged just before leaving the board when the board is opened again mid-save', async () => {
    // Arrange: the board is open, the user drags the card to Done and leaves
    // while the save is still on its way
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    const { finishSave, pendingSave } = holdSaveOpen()
    let dragSave = Promise.resolve()
    act(() => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      dragSave = trackBoardWrite(store.dispatch, pendingSave)
    })
    unmount()

    // Act: the board opens again with page data read before the save landed
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Assert: the drag stays on screen, and no fetch is sent yet
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).not.toHaveBeenCalled()

    // Act
    await act(async () => {
      finishSave()
      await dragSave
    })

    // Assert: with the save in the database, the board is fetched again
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('shows another board at once even while a save of the previous board is pending', () => {
    // Arrange: board-1 is open and a drag on it is still saving
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      void trackBoardWrite(store.dispatch, holdSaveOpen().pendingSave)
    })

    // Act: the user opens board-2
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-todo', 'board-2')],
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([
      makeCard('status-todo', 'board-2'),
    ])
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('shows another board at once when the page switches boards', () => {
    // Arrange: board-1 is open
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )

    // Act: the page now shows board-2
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-done', 'board-2')],
    })

    // Assert
    expect(store.getState().board.repoCards).toEqual([
      makeCard('status-done', 'board-2'),
    ])
    expect(store.getState().board.statusLists).toEqual(makeColumns('board-2'))
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('fetches a board once more when it was reopened through another board while its save was pending', async () => {
    // Arrange: board-1 is open and a drag of its card to Done is still saving
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    const { finishSave, pendingSave } = holdSaveOpen()
    let dragSave = Promise.resolve()
    act(() => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      dragSave = trackBoardWrite(store.dispatch, pendingSave)
    })

    // Act: the user opens board-2 and comes straight back; board-1's page
    // data was read before the save landed
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-todo', 'board-2')],
    })
    rerender(makePageData('status-todo'))

    // Assert: the old copy is all there is to show, and nothing is fetched
    // while the save is still on its way
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(readBoard).not.toHaveBeenCalled()

    // Act: the save lands
    await act(async () => {
      finishSave()
      await dragSave
    })

    // Assert: the board is fetched again, so the saved place shows up
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('does not fetch the next board because the previous one was waiting for the connection', () => {
    // Arrange: board-1 is open, offline, and waiting to be fetched again
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      setBrowserOnline(false)
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the user opens board-2, then the connection comes back
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-todo', 'board-2')],
    })
    act(() => {
      setBrowserOnline(true)
    })

    // Assert: board-2 came fresh from the server, and the notice is gone
    expect(readBoard).not.toHaveBeenCalled()
    expect(toast.dismiss).toHaveBeenCalledWith('board-refresh-offline')
  })

  test('holds the fetch back until every pending save has settled', async () => {
    // Arrange: two drags are saving and a failed save asks for a fresh copy
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    const firstDrag = holdSaveOpen()
    const secondDrag = holdSaveOpen()
    let firstDragSave = Promise.resolve()
    let secondDragSave = Promise.resolve()
    act(() => {
      firstDragSave = trackBoardWrite(store.dispatch, firstDrag.pendingSave)
      secondDragSave = trackBoardWrite(store.dispatch, secondDrag.pendingSave)
      store.dispatch(boardRefreshRequested())
    })

    // Act: only the first save lands
    await act(async () => {
      firstDrag.finishSave()
      await firstDragSave
    })

    // Assert: the second one is still on its way
    expect(readBoard).not.toHaveBeenCalled()

    // Act
    await act(async () => {
      secondDrag.finishSave()
      await secondDragSave
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  // React StrictMode (on in development) runs each effect twice when a
  // component mounts. The first run drops the old copy; the second must not
  // mistake that same copy for fresh page data.
  test('a refreshed copy that arrives after the page was rebuilt does not replace a dragged card under React StrictMode either', async () => {
    // Arrange: a fetch is on its way
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      {
        wrapper,
        reactStrictMode: true,
        initialProps: makePageData('status-todo'),
      },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    // The user drags the card to Done and the save finishes at once
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })

    // Act: the page is rebuilt with the copy fetched before the drag
    unmount()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      reactStrictMode: true,
      initialProps: makePageData('status-todo'),
    })

    // Assert: the drag stays on screen and the board is fetched once more
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('drops a fetch that answers after the board was left and opened again', async () => {
    // Arrange: a fetch is on its way, then the card is dragged and the page is rebuilt
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    await act(async () => {
      store.dispatch(boardSliceModule.setRepoCards([makeCard('status-done')]))
      await trackBoardWrite(store.dispatch, Promise.resolve())
    })
    unmount()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Act: the fetch from before the rebuild answers with the card in To Do
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })

    // Assert: the drag stays, and that answer is not the fetch the new page sent
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('reloads the page when the board cannot be shown', async () => {
    // Arrange
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the read answers that there is no board to show
    await act(async () => {
      answerThatTheBoardIsGone()
    })

    // Assert: reading it again would answer the same way
    expect(toast.error).toHaveBeenCalledWith(
      'The board could not be reloaded',
      expect.objectContaining({
        id: 'board-refresh-failed',
        action: expect.objectContaining({ label: 'Reload page' }) as object,
      }),
    )
    expect(readBoard).toHaveBeenCalledTimes(1)
  })

  test('offers another try when the board could not be reloaded', async () => {
    // Arrange
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act
    await act(async () => {
      failFetch(new Error('The server could not be reached'))
    })

    // Assert
    expect(toast.error).toHaveBeenCalledWith(
      'The board could not be reloaded',
      expect.objectContaining({
        id: 'board-refresh-failed',
        duration: 8_000,
        closeButton: true,
        action: expect.objectContaining({ label: 'Try again' }) as object,
      }),
    )
    expect(readBoard).toHaveBeenCalledTimes(1)

    // Act: Try again
    const notice = vi.mocked(toast.error).mock.calls[0]?.[1] as
      { action?: { onClick: () => void } } | undefined
    await act(async () => {
      notice?.action?.onClick()
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(2)
  })

  test('tries a route read again through the route', async () => {
    // Arrange: the read that must not wait behind a write fails
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })
    await act(async () => {
      failFetch(new Error('The server could not be reached'))
    })

    // Act
    const notice = vi.mocked(toast.error).mock.calls[0]?.[1] as
      { action?: { onClick: () => void } } | undefined
    await act(async () => {
      notice?.action?.onClick()
    })

    // Assert: the retry does not stand behind the write that has no answer
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(2)
    expect(readBoard).not.toHaveBeenCalled()
  })

  // Value: protects=a read that never answers stops blocking the next read, and Try again does not wait behind it; fails_when=sentRefreshRevision is still set after 15 seconds, the cards change, or Try again calls getBoardBundle again; why_new=the throw test answers at once, so its action has left the queue; seam=none; no_claim=a real network hang and the owner's GitHub account
  test('clears the refetch mark when the read brings no answer in 15 seconds', async () => {
    // Arrange: a read is in flight and the cards are still in To Do
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: 15 seconds pass and the read is still waiting
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert: the mark is clear, the cards did not move, and Try again sends one more read
    expect(store.getState().boardSync.sentRefreshRevision).toBeNull()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(toast.error).toHaveBeenCalledWith(
      'The board could not be reloaded',
      expect.objectContaining({
        duration: 8_000,
        closeButton: true,
        action: expect.objectContaining({ label: 'Try again' }),
      }),
    )
    const notice = vi.mocked(toast.error).mock.calls[0]?.[1] as
      { action?: { onClick: () => void } } | undefined
    await act(async () => {
      notice?.action?.onClick()
    })
    // The first read is still in the Server Action queue, so Try again uses the route
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  test('clears the refetch mark when a route read brings no answer in 15 seconds', async () => {
    // Arrange: the read that must not wait behind a write is still in flight
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act: 15 seconds pass
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert: the mark is clear, and Try again stays on the route
    expect(store.getState().boardSync.sentRefreshRevision).toBeNull()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    const notice = vi.mocked(toast.error).mock.calls[0]?.[1] as
      { action?: { onClick: () => void } } | undefined
    await act(async () => {
      notice?.action?.onClick()
    })
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(2)
    expect(readBoard).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  // Value: protects=a route refetch asked for during a read still goes out when that read brings no answer; fails_when=Try again is shown or the route read is not sent; why_new=the overdue test starts with no second ask; seam=none; no_claim=a real write that is still in Next's queue
  test('sends the route read already asked for when the board read brings no answer', async () => {
    // Arrange: a read is in flight, and a write that got no answer has already asked for the route
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert: the ask is not replaced by Try again, and the route read goes out
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
    expect(store.getState().boardSync.refreshBypassesActionQueue).toBe(false)
    vi.useRealTimers()
  })

  // Value: protects=an ordinary refresh does not cancel a route read that has not been sent; fails_when=refreshBypassesActionQueue is false before that route read goes out; why_new=the route-read test never asks for an ordinary refresh in between; seam=none; no_claim=the move dialog's own button
  test('keeps the route when an ordinary refresh is asked for the same board', async () => {
    // Arrange: a read is in flight and a route read is waiting behind it
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act: the same board asks again without naming the route
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Assert: the route read is still the one that will be sent
    expect(store.getState().boardSync.refreshBypassesActionQueue).toBe(true)
    expect(readBoardOutsideTheQueue).not.toHaveBeenCalled()
  })

  // Value: protects=a read that brings no answer sends the waiting refresh through the route; fails_when=Try again is shown or a second getBoardBundle is sent; why_new=the queued-route test already asked for the route; seam=none; no_claim=a Server Action that is still running in the browser
  test('sends the route when an ordinary refresh was waiting and the read brings no answer', async () => {
    // Arrange: a read is in flight and an ordinary refresh is waiting
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  // Value: protects=leaving the board does not leave the route-read flag set; fails_when=refreshBypassesActionQueue is still true; why_new=the unmount test does not ask for a route read first; seam=none; no_claim=the next board's own save
  test('clears the route-read flag when the board is left during a read', async () => {
    // Arrange: a read is in flight and a route read is waiting for it
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act
    unmount()
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert
    expect(store.getState().boardSync.refreshBypassesActionQueue).toBe(false)
    expect(store.getState().boardSync.isRefreshWanted).toBe(false)
    expect(toast.error).not.toHaveBeenCalled()
  })

  // Value: protects=Try again after the board has changed does not mark the open board for a route read; fails_when=refreshBypassesActionQueue becomes true; why_new=the other Try again tests stay on the same board; seam=none; no_claim=the toast still being on screen in a browser
  test('does nothing when Try again is clicked after another board is open', async () => {
    // Arrange: the read of board-1 brought no answer
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Act: board-2 is open, then Try again for board-1 is clicked
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-done', 'board-2')],
    })
    const notice = vi.mocked(toast.error).mock.calls[0]?.[1] as
      { action?: { onClick: () => void } } | undefined
    act(() => {
      notice?.action?.onClick()
    })

    // Assert
    expect(store.getState().boardSync.hydratedBoardId).toBe(
      toBoardId('board-2'),
    )
    expect(store.getState().boardSync.refreshBypassesActionQueue).toBe(false)
    expect(readBoardOutsideTheQueue).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  // Value: protects=opening another board does not leave the route-read flag set for the next refresh; fails_when=the next refresh calls fetchBoardBundle; why_new=the unmount test never opens a second board; seam=none; no_claim=a column edit still sitting in the Server Action queue
  test('reads through a Server Action after another board is opened while a route read was waiting', async () => {
    // Arrange: board-1's read is in flight and a route read is waiting behind it
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act: board-2 opens, the first read answers, then board-2 asks for an ordinary refresh
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-done', 'board-2')],
    })
    await act(async () => {
      answerFetch(makePageData('status-todo'))
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(2)
    expect(readBoardOutsideTheQueue).not.toHaveBeenCalled()
    expect(store.getState().board.repoCards).toEqual([
      makeCard('status-done', 'board-2'),
    ])
  })

  // Value: protects=coming back to a board still uses the route read that was waiting; fails_when=the return read calls getBoardBundle; why_new=the switch test asks for an ordinary refresh and would hide a cleared flag; seam=none; no_claim=the write that is still unanswered on the server
  test('uses the route when the board with a waiting route read is opened again', async () => {
    // Arrange: board-1's read is in flight and a route read is waiting
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act: open board-2, then come back to board-1
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-done', 'board-2')],
    })
    rerender(makePageData('status-todo'))

    // Assert: the waiting read is still the route, and board-1's cards stay
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
  })

  // Value: protects=a read that throws does not drop a route refresh already asked for; fails_when=Try again is shown or the route read is not sent; why_new=the overdue test is the only one that keeps that ask; seam=none; no_claim=the thrown error reaching Sentry from a real action
  test('sends the route read already asked for when the board read throws', async () => {
    // Arrange
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Act
    await act(async () => {
      failFetch(new Error('The server could not be reached'))
    })

    // Assert
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
  })

  // Value: protects=a refresh already asked for another board is not dropped when this board's read brings no answer; fails_when=isRefreshWanted is false or Try again is missing; why_new=the queued-route test asks for this same board; seam=none; no_claim=the other board's page
  test('keeps a refresh for another board when this board read brings no answer', async () => {
    // Arrange: board-1's read is in flight, and board-2 already asked for a refresh
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ boardId: toBoardId('board-2') }))
    })

    // Act
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert: board-1 can be tried again, and board-2's ask is still there
    expect(toast.error).toHaveBeenCalled()
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(store.getState().boardSync.refreshForBoardId).toBe(
      toBoardId('board-2'),
    )
    expect(readBoardOutsideTheQueue).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  // Value: protects=the answer that arrives after the limit is not written; fails_when=that answer's column replaces the cards; why_new=the overdue test never lets the late answer arrive; seam=none; no_claim=the browser Back button
  test('ignores a board read that answers after the 15 second limit', async () => {
    // Arrange: the read has already been given up
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Act: the late answer says the card is in Done
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert: the screen keeps To Do, and the late answer did not start another read
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(readBoard).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  // Value: protects=leaving the board releases the in-flight mark without an error toast; fails_when=the mark is still set or toast.error ran; why_new=the reopen test sends a new read before the old one answers; seam=none; no_claim=a second board's own save
  test('clears the refetch mark without a notice when the board is left before the read answers', async () => {
    // Arrange: a read is in flight
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the page is gone, then the read answers with the card in Done
    unmount()
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert: the mark is clear, the cards stay, and leaving is not shown as a failure
    expect(store.getState().boardSync.sentRefreshRevision).toBeNull()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(toast.error).not.toHaveBeenCalled()
  })

  // Generated by /ship coverage audit
  // Value: protects=a read that answers before 15 seconds replaces the cards and shows no error;
  //   fails_when=the deadline given to the read is shorter than 15 seconds, so that answer is dropped and Try again is shown;
  //   why_new=the overdue tests only move the clock to 15 seconds, and an immediate answer beats a zero timer;
  //   seam=none;
  //   no_claim=wall-clock delay (fake timers; the read is a held promise)
  test('shows the server copy when the read answers just before 15 seconds', async () => {
    // Arrange: a read is in flight and the cards are still in To Do
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: one millisecond before the limit, the read is still waiting
    await act(async () => {
      await vi.advanceTimersByTimeAsync(14_999)
    })

    // Assert: the board was not given up
    expect(toast.error).not.toHaveBeenCalled()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(store.getState().boardSync.sentRefreshRevision).not.toBeNull()

    // Act: the answer arrives with the card in Done
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert: that answer is shown, and Try again was not
    expect(store.getState().board.repoCards).toEqual([makeCard('status-done')])
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  // Generated by /ship coverage audit
  // Value: protects=leaving during a read that never answers clears the in-flight mark and shows no toast;
  //   fails_when=the overdue notice runs after the page is gone, or the mark stays set;
  //   why_new=the leave test answers the read, and the 15 second tests stay mounted;
  //   seam=none;
  //   no_claim=the next visit (the hook is unmounted and no new page is opened)
  test('clears the refetch mark without a notice when the read is still waiting 15 seconds after the board is left', async () => {
    // Arrange: a read is in flight
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    const { unmount } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    act(() => {
      store.dispatch(boardRefreshRequested())
    })

    // Act: the page is gone, and 15 seconds pass with no answer
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert: the mark is clear, the cards stay, and leaving is not a failure
    expect(store.getState().boardSync.sentRefreshRevision).toBeNull()
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  // Generated by /ship coverage audit
  // Value: protects=an unrecognized Server Action on refetch offers Reload page and is not sent to Sentry;
  //   fails_when=the stale-page check is removed or reads the wrong error, so Try again is offered;
  //   why_new=the throw test uses a plain Error, and the missing-board test resolves null;
  //   seam=none;
  //   no_claim=deploy detection (setup treats the error name as unrecognized; the read is mocked)
  test('offers Reload page when the read is rejected because this page is out of date', async () => {
    // Arrange
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    const stalePage = new Error(
      'Server Action "abc" was not found on the server.',
    )
    stalePage.name = 'UnrecognizedActionError'

    // Act
    await act(async () => {
      failFetch(stalePage)
    })

    // Assert: trying the same read again fails the same way
    expect(toast.error).toHaveBeenCalledWith(
      'This page is out of date. Reload the page and try again.',
      expect.objectContaining({
        id: 'board-refresh-failed',
        action: expect.objectContaining({ label: 'Reload page' }) as object,
      }),
    )
    expect(Sentry.captureException).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(store.getState().boardSync.sentRefreshRevision).toBeNull()
  })

  // Generated by /ship coverage audit
  // Value: protects=a read that answers after a newer read took the in-flight mark does not replace the cards;
  //   fails_when=the current-read check is removed, so the older answer is applied;
  //   why_new=leaving the board returns before that check, so the reopen test no longer reaches it;
  //   seam=none;
  //   no_claim=the write that invalidates a read (the test dispatches that request directly)
  test('drops a read that answers after its place was taken by a newer read', async () => {
    // Arrange: a read is in flight, then a newer read takes the in-flight mark
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })
    act(() => {
      store.dispatch(boardRefreshRequested())
    })
    act(() => {
      store.dispatch(boardRefreshRequested({ invalidateInFlight: true }))
    })

    // Act: the older read answers with the card in Done
    await act(async () => {
      answerFetch(makePageData('status-done'))
    })

    // Assert: the screen keeps To Do, and that answer did not start a third read
    expect(store.getState().board.repoCards).toEqual([makeCard('status-todo')])
    expect(toast.error).not.toHaveBeenCalled()
    expect(readBoard).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  test('reads through the route when the fetch must not wait behind a write', () => {
    // Arrange
    const { store, wrapper } = createAppStore()
    renderHook((pageData: PageData) => useBoardServerSync(pageData), {
      wrapper,
      initialProps: makePageData('status-todo'),
    })

    // Act
    act(() => {
      store.dispatch(boardRefreshRequested({ bypassActionQueue: true }))
    })

    // Assert
    expect(readBoardOutsideTheQueue).toHaveBeenCalledTimes(1)
    expect(readBoardOutsideTheQueue).toHaveBeenCalledWith(toBoardId('board-1'))
    expect(readBoard).not.toHaveBeenCalled()
  })

  test('does not fetch a board that is not the one on screen', () => {
    // Arrange: board-2 is on screen
    const { store, wrapper } = createAppStore()
    const { rerender } = renderHook(
      (pageData: PageData) => useBoardServerSync(pageData),
      { wrapper, initialProps: makePageData('status-todo') },
    )
    rerender({
      boardId: toBoardId('board-2'),
      statusLists: makeColumns('board-2'),
      repoCards: [makeCard('status-todo', 'board-2')],
    })

    // Act: a save of board-1 asks for board-1
    act(() => {
      store.dispatch(boardRefreshRequested({ boardId: toBoardId('board-1') }))
    })

    // Assert
    expect(readBoard).not.toHaveBeenCalled()

    // Act: board-1 is on screen again
    rerender(makePageData('status-todo'))

    // Assert
    expect(readBoard).toHaveBeenCalledTimes(1)
    expect(readBoard).toHaveBeenCalledWith(toBoardId('board-1'))
  })
})
