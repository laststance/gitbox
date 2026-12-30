/**
 * Unit Tests: the websites on a board after a save of the Set Website dialog
 *
 * Each test holds the Server Action and answers it when "the server answers".
 *
 * @see src/hooks/board/useWebsiteLinks.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import * as Sentry from '@sentry/nextjs'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  useWebsiteLinks,
  type WebsiteSaveOutcome,
} from '@/hooks/board/useWebsiteLinks'
import { setWebsite } from '@/lib/actions/project-info'
import type { ActionResult } from '@/lib/actions/types'
import boardSyncReducer from '@/lib/redux/slices/boardSyncSlice'

vi.mock('@/lib/actions/project-info', () => ({ setWebsite: vi.fn() }))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

type WebsitesByCard = Record<string, string[]>

/** Holds the next save until the test answers it. */
function holdAnswer() {
  const { promise, resolve, reject } =
    Promise.withResolvers<ActionResult<string[]>>()
  vi.mocked(setWebsite).mockReturnValueOnce(promise)
  return { answer: resolve, breakOff: reject }
}

/** The hook on a board of its own store. */
function renderWebsites(initialWebsiteLinks: WebsitesByCard) {
  const store = configureStore({ reducer: { boardSync: boardSyncReducer } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  const initialProps: {
    initialWebsiteLinks: WebsitesByCard
    fetchedWebsiteLinks: WebsitesByCard | null
  } = { initialWebsiteLinks, fetchedWebsiteLinks: null }
  const hook = renderHook((props) => useWebsiteLinks(props), {
    wrapper,
    initialProps,
  })
  return {
    store,
    websiteLinks: () => hook.result.current.websiteLinks,
    /** Starts a save of card-1; `outcome` is what the dialog learns. */
    startSave: (shownWebsites: string[], website: string) => {
      const learned: { outcome: WebsiteSaveOutcome | null } = { outcome: null }
      act(() => {
        void hook.result.current
          .saveWebsite('card-1', shownWebsites, website)
          .then((outcome) => {
            learned.outcome = outcome
          })
      })
      return learned
    },
    /** A fetch of the board was applied. */
    applyFetch: (fetchedWebsiteLinks: WebsitesByCard): void =>
      hook.rerender({ initialWebsiteLinks, fetchedWebsiteLinks }),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useWebsiteLinks', () => {
  test('shows the website once the server has stored it, not before', async () => {
    // Arrange
    const board = renderWebsites({ 'card-1': [], 'card-2': [] })
    const { answer } = holdAnswer()

    // Act
    const learned = board.startSave([], 'https://a.test')

    // Assert
    expect(setWebsite).toHaveBeenCalledWith('card-1', [], 'https://a.test')
    expect(board.websiteLinks()['card-1']).toEqual([])
    await act(async () => answer({ success: true, data: ['https://a.test/'] }))
    expect(board.websiteLinks()).toEqual({
      'card-1': ['https://a.test/'],
      'card-2': [],
    })
    expect(learned.outcome).toEqual({ status: 'stored' })
  })

  test('hands the reason of a refusal to the dialog and changes nothing', async () => {
    // Arrange
    const board = renderWebsites({ 'card-1': ['https://old.test/'] })
    const { answer } = holdAnswer()

    // Act
    const learned = board.startSave(['https://old.test/'], 'https://a.test')
    await act(async () => answer({ success: false, error: 'Card not found' }))

    // Assert
    expect(learned.outcome).toEqual({
      status: 'refused',
      message: 'Card not found',
    })
    expect(board.websiteLinks()['card-1']).toEqual(['https://old.test/'])
    expect(board.store.getState().boardSync.isRefreshWanted).toBe(false)
  })

  test('has the board fetched when another website was saved meanwhile, and shows what the fetch brings', async () => {
    // Arrange
    const board = renderWebsites({ 'card-1': [] })
    const { answer } = holdAnswer()

    // Act
    const learned = board.startSave([], 'https://a.test')
    await act(async () =>
      answer({
        success: false,
        error: 'The website was changed elsewhere. Nothing was saved.',
        errorCode: 'WEBSITE_CHANGED',
      }),
    )

    // Assert
    expect(learned.outcome).toMatchObject({ status: 'changed' })
    expect(board.store.getState().boardSync.isRefreshWanted).toBe(true)
    board.applyFetch({ 'card-1': ['https://agent.test/'] })
    expect(board.websiteLinks()['card-1']).toEqual(['https://agent.test/'])
  })

  test('tells the dialog after 15 seconds that nobody knows, and has the board fetched', async () => {
    // Arrange
    const board = renderWebsites({ 'card-1': [] })
    const { answer } = holdAnswer()
    const learned = board.startSave([], 'https://a.test')

    // Act
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Assert
    expect(learned.outcome).toEqual({ status: 'unconfirmed' })
    expect(board.store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(Sentry.captureMessage).toHaveBeenCalledOnce()

    // A late answer is left to the fetch that follows it
    await act(async () => answer({ success: true, data: ['https://a.test/'] }))
    expect(board.websiteLinks()['card-1']).toEqual([])
  })

  test('does not call a request that broke off a refusal: it may be stored', async () => {
    // Arrange
    const board = renderWebsites({ 'card-1': [] })
    const { breakOff } = holdAnswer()

    // Act
    const learned = board.startSave([], 'https://a.test')
    await act(async () => breakOff(new Error('Failed to fetch')))

    // Assert
    expect(learned.outcome).toEqual({ status: 'unconfirmed' })
    expect(board.store.getState().boardSync.isRefreshWanted).toBe(true)
  })
})
