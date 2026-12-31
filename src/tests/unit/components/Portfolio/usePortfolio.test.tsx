/**
 * Unit Tests: usePortfolio
 *
 * A change shows at once, goes back when the server refuses it, and stays
 * while nobody knows. Two changes of one repository land in the order they
 * were made, whatever happens to the first.
 *
 * @see src/components/Portfolio/usePortfolio.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type * as UsePortfolioModule from '@/components/Portfolio/usePortfolio'
import type { SaveChange } from '@/components/Portfolio/usePortfolio'
import type { ActionResult } from '@/lib/actions/types'
import type {
  DefaultBranchById,
  OpenWorkById,
  Portfolio,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioChange } from '@/lib/portfolio/model'
import portfolioReducer from '@/lib/redux/slices/portfolioSlice'
import { buildRepository } from '@/tests/unit/portfolio-repository'

type UsePortfolio = (typeof UsePortfolioModule)['usePortfolio']
type SaveResult = ActionResult<{ change: PortfolioChange; savedAt: number }>

const { saveRepositoryPortfolio } = vi.hoisted(() => ({
  saveRepositoryPortfolio:
    vi.fn<(ids: number[], change: PortfolioChange) => Promise<SaveResult>>(),
}))
vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio,
}))
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}))
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

/** When the server read the page's data, and a moment after it. */
const LOADED_AT = 1_798_380_000_000
const AFTER_LOAD = LOADED_AT + 5_000

const nsx = buildRepository({ id: 1, name: 'nsx' })
const gitbox = buildRepository({ id: 2, name: 'gitbox' })

const FAILING = {
  defaultBranch: {
    status: 'known',
    ci: 'failing',
    lastHumanCommit: {
      status: 'found',
      at: '2026-12-26T12:00:00Z',
      hoursAgo: 24,
    },
  },
} as const

function buildPortfolio(overrides: Partial<Portfolio> = {}): Portfolio {
  return {
    repositories: [nsx, gitbox],
    openWorkById: new Promise<OpenWorkById>(() => undefined),
    defaultBranchById: new Promise<DefaultBranchById>(() => undefined),
    loadedAt: LOADED_AT,
    ...overrides,
  }
}

/** A save whose answer the test gives. */
function holdNextSave(): {
  store: (change: PortfolioChange, savedAt?: number) => Promise<void>
  refuse: (error: string) => Promise<void>
  breakOff: () => Promise<void>
} {
  const { promise, resolve, reject } = Promise.withResolvers<SaveResult>()
  saveRepositoryPortfolio.mockReturnValueOnce(promise)
  const settle = async (end: () => void): Promise<void> =>
    act(async () => {
      end()
      await vi.advanceTimersByTimeAsync(0)
    })
  return {
    store: async (change, savedAt = AFTER_LOAD): Promise<void> =>
      settle(() => resolve({ success: true, data: { change, savedAt } })),
    refuse: async (error): Promise<void> =>
      settle(() => resolve({ success: false, error })),
    breakOff: async (): Promise<void> =>
      settle(() => reject(new TypeError('Failed to fetch'))),
  }
}

describe('usePortfolio', () => {
  // A module of its own for each test: the queue of the saves lives in it,
  // and a save without an answer would hold back those of the next test
  let usePortfolio: UsePortfolio
  let warnWhenOverdue: (typeof UsePortfolioModule)['warnWhenOverdue']
  let store: ReturnType<typeof buildStore>

  const buildStore = () =>
    configureStore({ reducer: { portfolio: portfolioReducer } })

  const renderPortfolio = (portfolio = buildPortfolio()) => {
    const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
      <Provider store={store}>{children}</Provider>
    )
    return renderHook((shown: Portfolio) => usePortfolio(shown), {
      initialProps: portfolio,
      wrapper,
    })
  }
  /** Makes a change and lets it be sent. */
  const save = async (
    saveChange: SaveChange,
    change: PortfolioChange,
    targets = [nsx],
  ): Promise<boolean | 'waiting'> => {
    let outcome: boolean | 'waiting' = 'waiting'
    await act(async () => {
      void saveChange(targets, change).then((isStored) => {
        outcome = isStored
      })
      await vi.advanceTimersByTimeAsync(0)
    })
    return outcome
  }

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.resetModules()
    ;({ usePortfolio, warnWhenOverdue } =
      await import('@/components/Portfolio/usePortfolio'))
    store = buildStore()
  })
  afterEach(async () => {
    // A save without an answer keeps its listener on the window for that long
    await act(async () => vi.advanceTimersByTimeAsync(15_000))
    vi.useRealTimers()
    vi.clearAllMocks()
    saveRepositoryPortfolio.mockReset()
  })

  test('a stage shows before the server has answered and stays once it is stored', async () => {
    // Arrange
    const answer = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    const stageBeforeAnswer = result.current.repositories[0]?.stage
    await answer.store({ stage: 'Active' })

    // Assert
    expect(stageBeforeAnswer).toBe('Active')
    expect(result.current.repositories[0]?.stage).toBe('Active')
    expect(result.current.repositories[1]?.stage).toBe('Inbox')
    expect(toast.success).toHaveBeenCalledWith(
      'laststance/nsx moved to Active',
      expect.objectContaining({
        id: expect.stringMatching(/^portfolio-saved-\d+$/),
      }),
    )
  })

  test('"Undo" brings back the stage each repository had before one move of many', async () => {
    // Arrange
    saveRepositoryPortfolio.mockImplementation(async (_ids, change) => ({
      success: true,
      data: { change, savedAt: AFTER_LOAD },
    }))
    const paused = { ...gitbox, stage: 'Paused' as const }
    const { result } = renderPortfolio(
      buildPortfolio({ repositories: [nsx, paused] }),
    )
    await save(result.current.saveChange, { stage: 'Archived' }, [nsx, paused])
    const [, options] = vi.mocked(toast.success).mock.calls[0] ?? []

    // Act
    const { action } = options as {
      action: { label: string; onClick: () => void }
    }
    await act(async () => {
      action.onClick()
      await vi.advanceTimersByTimeAsync(0)
    })

    // Assert
    expect(action.label).toBe('Undo')
    expect(result.current.repositories.map(({ stage }) => stage)).toEqual([
      'Inbox',
      'Paused',
    ])
    expect(saveRepositoryPortfolio.mock.calls.slice(1)).toEqual([
      [[1], { stage: 'Inbox' }],
      [[2], { stage: 'Paused' }],
    ])
  })

  test('a next action has no "Undo": the text stands in its field', async () => {
    // Arrange
    const answer = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { nextAction: 'Ship it' })
    await answer.store({ nextAction: 'Ship it' })

    // Assert
    const [title, options] = vi.mocked(toast.success).mock.lastCall ?? []
    expect(title).toBe('laststance/nsx saved')
    expect(options).toMatchObject({ action: undefined, cancel: undefined })
  })

  test('a save after a move takes the "Undo" of that move off the toast', async () => {
    // Arrange
    const move = holdNextSave()
    const nextAction = holdNextSave()
    const { result } = renderPortfolio()
    await save(result.current.saveChange, { stage: 'Active' })
    await move.store({ stage: 'Active' })

    // Act
    await save(result.current.saveChange, { nextAction: 'Ship it' }, [gitbox])
    await nextAction.store({ nextAction: 'Ship it' })

    // Assert: Sonner keeps what the new toast does not name
    const [, options] = vi.mocked(toast.success).mock.lastCall ?? []
    expect(options).toStrictEqual({
      id: vi.mocked(toast.success).mock.calls[0]?.[1]?.id,
      duration: undefined,
      action: undefined,
      cancel: undefined,
      classNames: undefined,
      onAutoClose: expect.any(Function),
      onDismiss: expect.any(Function),
    })
  })

  test('a refused stage goes back to the one before it and the message of the server is shown', async () => {
    // Arrange
    const answer = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Done' })
    await answer.refuse('Too many repository stage requests.')

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Inbox')
    expect(toast.error).toHaveBeenCalledWith('Failed to save the change', {
      description: 'Too many repository stage requests.',
    })
  })

  test('two repositories change at the same time, and one refusal leaves the other alone', async () => {
    // Arrange
    const first = holdNextSave()
    const second = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' }, [nsx])
    await save(result.current.saveChange, { stage: 'Paused' }, [gitbox])
    const stagesOnTheWay = result.current.repositories.map(({ stage }) => stage)
    await first.refuse('Refused')
    await second.store({ stage: 'Paused' })

    // Assert
    expect(stagesOnTheWay).toEqual(['Active', 'Paused'])
    expect(result.current.repositories.map(({ stage }) => stage)).toEqual([
      'Inbox',
      'Paused',
    ])
  })

  test('the second stage of one repository is sent only after the first was answered', async () => {
    // Arrange
    const first = holdNextSave()
    const second = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    await save(result.current.saveChange, { stage: 'Paused' })
    const callsBeforeAnswer = saveRepositoryPortfolio.mock.calls.length
    await first.store({ stage: 'Active' }, AFTER_LOAD)
    const callsAfterAnswer = saveRepositoryPortfolio.mock.calls.length
    await second.store({ stage: 'Paused' }, AFTER_LOAD + 1)

    // Assert
    expect(callsBeforeAnswer).toBe(1)
    expect(callsAfterAnswer).toBe(2)
    expect(result.current.repositories[0]?.stage).toBe('Paused')
  })

  test('a refused first stage leaves the second one of the same repository on screen', async () => {
    // Arrange
    const first = holdNextSave()
    holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    await save(result.current.saveChange, { stage: 'Paused' })
    await first.refuse('Refused')

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Paused')
  })

  test('a refused second stage brings back the first one, which was stored', async () => {
    // Arrange
    const first = holdNextSave()
    const second = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    await save(result.current.saveChange, { stage: 'Paused' })
    await first.store({ stage: 'Active' })
    await second.refuse('Refused')

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Active')
  })

  test('without an answer in 15 seconds the new stage stays, and "Reload page" is offered', async () => {
    // Arrange
    holdNextSave()
    const { result } = renderPortfolio()
    let isStored: boolean | null = null

    // Act
    await act(async () => {
      void result.current
        .saveChange([nsx], { stage: 'Active' })
        .then((outcome) => {
          isStored = outcome
        })
      await vi.advanceTimersByTimeAsync(15_000)
    })

    // Assert
    expect(isStored).toBe(false)
    expect(result.current.repositories[0]?.stage).toBe('Active')
    expect(toast.warning).toHaveBeenCalledWith(
      'Could not confirm that the change was saved',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Reload page' }),
      }),
    )
  })

  test('a refusal that comes after the 15 seconds puts the old stage back', async () => {
    // Arrange
    const answer = holdNextSave()
    const { result } = renderPortfolio()
    await save(result.current.saveChange, { stage: 'Active' })
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Act
    await answer.refuse('Refused')

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Inbox')
    expect(toast.dismiss).toHaveBeenCalledWith('portfolio-save-unconfirmed')
    expect(toast.error).toHaveBeenCalledWith('Failed to save the change', {
      description: 'Refused',
    })
  })

  test.each(['a stage', 'a note or a v1 plan'])(
    'the browser asks before it leaves the page until %s is saved',
    async (kind) => {
      // Arrange
      const { promise, resolve } = Promise.withResolvers<SaveResult>()
      saveRepositoryPortfolio.mockReturnValueOnce(promise)
      const { result } = renderPortfolio()
      const doesBrowserAsk = (): boolean => {
        const leaving = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(leaving)
        return leaving.defaultPrevented
      }
      expect(doesBrowserAsk()).toBe(false)

      // Act
      if (kind === 'a stage') {
        await save(result.current.saveChange, { stage: 'Active' })
      } else {
        void warnWhenOverdue('save-1', promise, 'upsertProjectInfo')
      }

      // Assert
      expect(doesBrowserAsk()).toBe(true)
      await act(async () => {
        resolve({
          success: true,
          data: { change: { stage: 'Active' }, savedAt: AFTER_LOAD },
        })
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(doesBrowserAsk()).toBe(false)
    },
  )

  test('the warning stays until every save without an answer has one', async () => {
    // Arrange
    const first = holdNextSave()
    const second = holdNextSave()
    const { result } = renderPortfolio()
    await save(result.current.saveChange, { stage: 'Active' }, [nsx])
    await save(result.current.saveChange, { stage: 'Done' }, [gitbox])
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Act
    await first.store({ stage: 'Active' })
    const dismissalsAfterFirst = vi.mocked(toast.dismiss).mock.calls.length
    await second.store({ stage: 'Done' })

    // Assert
    expect(dismissalsAfterFirst).toBe(0)
    expect(toast.dismiss).toHaveBeenCalledExactlyOnceWith(
      'portfolio-save-unconfirmed',
    )
  })

  test('a save the database did not answer stays on screen, with "Reload page"', async () => {
    // Arrange
    saveRepositoryPortfolio.mockResolvedValueOnce({
      success: false,
      error: 'Could not confirm that the change was saved.',
      errorCode: 'PORTFOLIO_SAVE_UNCONFIRMED',
    })
    const { result } = renderPortfolio()

    // Act
    const isStored = await save(result.current.saveChange, { stage: 'Active' })

    // Assert
    expect(isStored).toBe(false)
    expect(result.current.repositories[0]?.stage).toBe('Active')
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith(
      'Could not confirm that the change was saved',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Reload page' }),
      }),
    )
  })

  test('a save whose connection breaks off goes back, and the next one is still sent', async () => {
    // Arrange
    const first = holdNextSave()
    const second = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' }, [nsx])
    await save(result.current.saveChange, { stage: 'Done' }, [gitbox])
    await first.breakOff()
    await second.store({ stage: 'Done' })

    // Assert
    expect(result.current.repositories.map(({ stage }) => stage)).toEqual([
      'Inbox',
      'Done',
    ])
    expect(toast.error).toHaveBeenCalledWith(
      'Failed to save the change',
      expect.objectContaining({
        description:
          'The connection broke off. Reload the page to see what was saved.',
      }),
    )
  })

  test('without a connection the user is told so', async () => {
    // Arrange
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const answer = holdNextSave()
    const { result } = renderPortfolio()

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    await answer.breakOff()

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Inbox')
    expect(toast.error).toHaveBeenCalledWith('Failed to save the change', {
      description: "You're offline. Try again when the connection is back.",
    })
    vi.mocked(vi.spyOn(navigator, 'onLine', 'get')).mockRestore()
  })

  test('a stage keeps the next action and the priority of the repository', async () => {
    // Arrange
    const planned = buildRepository({
      id: 1,
      nextAction: 'Publish the guide',
      priority: 'High',
    })
    const answer = holdNextSave()
    const { result } = renderPortfolio(
      buildPortfolio({ repositories: [planned] }),
    )

    // Act
    await save(result.current.saveChange, { stage: 'Active' })
    await answer.store({ stage: 'Active' })

    // Assert
    expect(saveRepositoryPortfolio).toHaveBeenCalledWith([1], {
      stage: 'Active',
    })
    expect(result.current.repositories[0]).toEqual({
      ...planned,
      stage: 'Active',
    })
  })

  test('Back shows the saved stage, although the page has the data from before it', async () => {
    // Arrange
    const portfolio = buildPortfolio()
    const answer = holdNextSave()
    const firstVisit = renderPortfolio(portfolio)
    await save(firstVisit.result.current.saveChange, { stage: 'Active' })
    await answer.store({ stage: 'Active' }, AFTER_LOAD)
    firstVisit.unmount()

    // Act
    const { result } = renderPortfolio(portfolio)

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Active')
  })

  test('data read after the save wins: a stage changed in another tab is shown', async () => {
    // Arrange
    const answer = holdNextSave()
    const { result, rerender } = renderPortfolio()
    await save(result.current.saveChange, { stage: 'Active' })
    await answer.store({ stage: 'Active' }, AFTER_LOAD)

    // Act
    rerender(
      buildPortfolio({
        repositories: [{ ...nsx, stage: 'Done' }, gitbox],
        loadedAt: AFTER_LOAD + 1,
      }),
    )

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Done')
  })

  test('new page data does not undo a stage that is still on its way', async () => {
    // Arrange
    holdNextSave()
    const { result, rerender } = renderPortfolio()
    await save(result.current.saveChange, { stage: 'Active' })

    // Act
    rerender(buildPortfolio({ loadedAt: AFTER_LOAD }))

    // Assert
    expect(result.current.repositories[0]?.stage).toBe('Active')
  })

  test('the counts show once they have arrived, and a repository without one says so', async () => {
    // Arrange
    const loading = [nsx, gitbox].map((repository) => ({
      ...repository,
      openWork: { status: 'loading' as const },
    }))
    const { promise, resolve } = Promise.withResolvers<OpenWorkById>()
    const { result } = renderPortfolio(
      buildPortfolio({ repositories: loading, openWorkById: promise }),
    )
    const isWaitingBefore = result.current.isWaitingFor('open-prs')

    // Act
    await act(async () =>
      resolve({
        1: {
          openWork: { status: 'known', issues: 3, pullRequests: 1 },
          lastPush: { at: '2026-12-27T11:00:00Z', hoursAgo: 1 },
        },
      }),
    )

    // Assert
    expect(isWaitingBefore).toBe(true)
    expect(result.current.isWaitingFor('open-prs')).toBe(false)
    expect(result.current.repositories[0]).toMatchObject({
      openWork: { status: 'known', issues: 3, pullRequests: 1 },
      lastPush: { hoursAgo: 1 },
    })
    expect(result.current.repositories[1]?.openWork).toEqual({
      status: 'unavailable',
    })
  })

  test('a repository that is new on a page sent again is still being counted, not "unavailable"', async () => {
    // Arrange
    const known = {
      openWork: { status: 'known' as const, issues: 3, pullRequests: 0 },
      lastPush: null,
    }
    const loadingGitbox = {
      ...gitbox,
      openWork: { status: 'loading' as const },
    }
    const { result, rerender } = renderPortfolio(
      buildPortfolio({
        repositories: [nsx],
        openWorkById: Promise.resolve({ 1: known }),
      }),
    )
    await act(async () => undefined)

    // Act
    const next = Promise.withResolvers<OpenWorkById>()
    rerender(
      buildPortfolio({
        repositories: [nsx, loadingGitbox],
        openWorkById: next.promise,
      }),
    )
    const whileCounting = result.current.repositories.map(
      ({ openWork }) => openWork.status,
    )
    await act(async () => next.resolve({ 1: known }))

    // Assert
    expect(whileCounting).toEqual(['known', 'loading'])
    expect(
      result.current.repositories.map(({ openWork }) => openWork.status),
    ).toEqual(['known', 'unavailable'])
  })

  test('a stream that breaks off leaves every count unavailable', async () => {
    // Arrange
    const { promise, reject } = Promise.withResolvers<OpenWorkById>()
    const { result } = renderPortfolio(
      buildPortfolio({ openWorkById: promise }),
    )

    // Act
    await act(async () => reject(new Error('Connection closed.')))

    // Assert
    expect(result.current.isWaitingFor('open-prs')).toBe(false)
    expect(
      result.current.repositories.map(({ openWork }) => openWork.status),
    ).toEqual(['unavailable', 'unavailable'])
  })

  test('counts that arrive before CI show at once, and only Needs attention waits for CI', async () => {
    // Arrange
    const counts = Promise.withResolvers<OpenWorkById>()
    const branches = Promise.withResolvers<DefaultBranchById>()
    const loading = {
      ...nsx,
      openWork: { status: 'loading' as const },
      defaultBranch: { status: 'loading' as const },
    }
    const { result } = renderPortfolio(
      buildPortfolio({
        repositories: [loading],
        openWorkById: counts.promise,
        defaultBranchById: branches.promise,
      }),
    )

    // Act
    await act(async () =>
      counts.resolve({
        1: {
          openWork: { status: 'known', issues: 3, pullRequests: 0 },
          lastPush: null,
        },
      }),
    )
    const [withCounts] = result.current.repositories
    const isWaitingForCi = {
      openIssues: result.current.isWaitingFor('open-issues'),
      needsAttention: result.current.isWaitingFor('needs-attention'),
    }
    await act(async () => branches.resolve({ 1: FAILING }))

    // Assert
    expect(withCounts).toMatchObject({
      openWork: { status: 'known', issues: 3 },
      defaultBranch: { status: 'loading' },
    })
    expect(isWaitingForCi).toEqual({ openIssues: false, needsAttention: true })
    expect(result.current.isWaitingFor('needs-attention')).toBe(false)
    expect(result.current.repositories[0]).toMatchObject({
      openWork: { status: 'known', issues: 3 },
      ...FAILING,
    })
  })

  test('CI that arrives before the counts stays when they follow', async () => {
    // Arrange
    const counts = Promise.withResolvers<OpenWorkById>()
    const { result } = renderPortfolio(
      buildPortfolio({
        repositories: [nsx],
        openWorkById: counts.promise,
        defaultBranchById: Promise.resolve({ 1: FAILING }),
      }),
    )
    await act(async () => undefined)
    const beforeCounts = result.current.repositories[0]?.defaultBranch

    // Act
    await act(async () => counts.resolve({}))

    // Assert
    expect(beforeCounts).toEqual(FAILING.defaultBranch)
    expect(result.current.repositories[0]).toMatchObject({
      openWork: { status: 'unavailable' },
      ...FAILING,
    })
  })

  test('without an answer about CI the counts stay, and the repository says so', async () => {
    // Arrange
    const { result } = renderPortfolio(
      buildPortfolio({
        repositories: [nsx],
        openWorkById: Promise.resolve({
          1: {
            openWork: { status: 'known', issues: 3, pullRequests: 0 },
            lastPush: null,
          },
        }),
        defaultBranchById: Promise.reject(new Error('Connection closed.')),
      }),
    )

    // Act
    await act(async () => undefined)

    // Assert
    expect(result.current.isWaitingFor('needs-attention')).toBe(false)
    expect(result.current.repositories[0]).toMatchObject({
      openWork: { status: 'known', issues: 3 },
      defaultBranch: { status: 'unavailable' },
    })
  })
})
