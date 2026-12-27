/**
 * Component Tests: Focus Board
 *
 * Moves by the button of a card, what a refusal and a missing answer do, the
 * count of `Now`, and `Compare`, with the Server Action replaced. Dragging
 * needs a layout, so it is in e2e/logged-in/focus-board.spec.ts.
 *
 * @see src/components/Portfolio/FocusBoard.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type * as FocusBoardModule from '@/components/Portfolio/FocusBoard'
import type { ActionResult } from '@/lib/actions/types'
import type { OpenWorkById } from '@/lib/portfolio/load-portfolio'
import type {
  PortfolioChange,
  PortfolioRepository,
} from '@/lib/portfolio/model'
import portfolioReducer, {
  portfolioSaveStarted,
  portfolioSaveStored,
} from '@/lib/redux/slices/portfolioSlice'
import { buildRepository } from '@/tests/unit/portfolio-repository'

type SaveResult = ActionResult<{ change: PortfolioChange; savedAt: number }>

const { saveRepositoryPortfolio, refresh } = vi.hoisted(() => ({
  saveRepositoryPortfolio:
    vi.fn<(ids: number[], change: PortfolioChange) => Promise<SaveResult>>(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio,
}))
vi.mock('next/navigation', () => {
  const router = { refresh }
  return {
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(window.location.search),
    unstable_isUnrecognizedActionError: () => false,
  }
})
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

const nsx = buildRepository({ id: 1, name: 'nsx', stage: 'Someday' })
const gitbox = buildRepository({ id: 2, name: 'gitbox', stage: 'Someday' })
const skills = buildRepository({ id: 3, name: 'skills', stage: 'Active' })

const ACTIVE_REPOSITORIES = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, index) =>
  buildRepository({ id: index + 1, name, stage: 'Active' }),
)

const column = (name: string): HTMLElement =>
  screen.getByRole('region', { name })
const cardsIn = (name: string): (string | null)[] =>
  within(column(name))
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent)
const press = async (user: UserEvent, name: string): Promise<void> =>
  user.click(screen.getByRole('button', { name }))

describe('Focus Board', () => {
  // A module of its own for each test: the queue of the saves and the answers
  // that were on the screen live in modules
  let FocusBoard: (typeof FocusBoardModule)['FocusBoard']
  let store: ReturnType<typeof buildStore>

  const buildStore = () =>
    configureStore({ reducer: { portfolio: portfolioReducer } })

  /** Renders the page at an address. */
  const renderFocusBoard = (
    repositories: PortfolioRepository[],
    {
      address = '/focus',
      leftOutCount = 0,
      areCountsHeld = false,
    }: {
      address?: string
      leftOutCount?: number
      areCountsHeld?: boolean
    } = {},
  ) => {
    window.history.replaceState(null, '', address)
    const openWorkById = new Promise<OpenWorkById>((resolve) => {
      if (areCountsHeld) return
      resolve(
        Object.fromEntries(
          repositories.flatMap(({ id, openWork, lastPush }) =>
            openWork.status === 'known' ? [[id, { openWork, lastPush }]] : [],
          ),
        ),
      )
    })
    return render(
      <Provider store={store}>
        <FocusBoard
          portfolio={{ repositories, openWorkById, loadedAt: LOADED_AT }}
          leftOutCount={leftOutCount}
        />
      </Provider>,
    )
  }

  beforeEach(async () => {
    vi.resetModules()
    ;({ FocusBoard } = await import('@/components/Portfolio/FocusBoard'))
    store = buildStore()
    saveRepositoryPortfolio.mockImplementation(async (_ids, change) => ({
      success: true,
      data: { change, savedAt: AFTER_LOAD },
    }))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  test('leads a repository from Start over Polish and Ship to Reopen', async () => {
    // Arrange
    const user = userEvent.setup()
    renderFocusBoard([nsx])
    expect(cardsIn('Later')).toEqual(['laststance/nsx'])

    // Act + Assert
    await press(user, 'Start laststance/nsx')
    expect(cardsIn('Now')).toEqual(['laststance/nsx'])
    await press(user, 'Polish laststance/nsx')
    expect(cardsIn('Now')).toEqual(['laststance/nsx'])
    await press(user, 'Ship laststance/nsx')
    expect(cardsIn('Shipped')).toEqual(['laststance/nsx'])
    await press(user, 'Reopen laststance/nsx')
    expect(cardsIn('Now')).toEqual(['laststance/nsx'])
    await waitFor(() =>
      expect(saveRepositoryPortfolio.mock.calls).toEqual([
        [[1], { stage: 'Active' }],
        [[1], { stage: 'Polish' }],
        [[1], { stage: 'Done' }],
        [[1], { stage: 'Active' }],
      ]),
    )
  })

  test('a double-click on Start leaves the next card alone', async () => {
    // Arrange: nsx moves up to where gitbox stood
    const user = userEvent.setup()
    renderFocusBoard([gitbox, nsx])
    const start = screen.getByRole('button', {
      name: 'Start laststance/gitbox',
    })

    // Act
    await user.pointer([
      { keys: '[MouseLeft]', target: start },
      {
        keys: '[MouseLeft]',
        target: screen.getByRole('button', { name: 'Start laststance/nsx' }),
      },
    ])

    // Assert
    expect(cardsIn('Now')).toEqual(['laststance/gitbox'])
    expect(cardsIn('Later')).toEqual(['laststance/nsx'])
  })

  test('a refused move goes back, and a card moved meanwhile stays', async () => {
    // Arrange: the first save waits for its answer
    const user = userEvent.setup()
    const first = Promise.withResolvers<SaveResult>()
    saveRepositoryPortfolio.mockReturnValueOnce(first.promise)
    renderFocusBoard([nsx, gitbox])

    // Act
    await press(user, 'Start laststance/nsx')
    await press(user, 'Start laststance/gitbox')
    expect(cardsIn('Now')).toEqual(['laststance/gitbox', 'laststance/nsx'])
    await act(async () =>
      first.resolve({ success: false, error: 'Too many requests.' }),
    )

    // Assert
    expect(cardsIn('Later')).toEqual(['laststance/nsx'])
    expect(cardsIn('Now')).toEqual(['laststance/gitbox'])
    expect(toast.error).toHaveBeenCalledWith('Failed to save the change', {
      description: 'Too many requests.',
    })
  })

  test('a move without an answer in time stays and says that nobody knows', async () => {
    // Arrange
    vi.useFakeTimers()
    saveRepositoryPortfolio.mockReturnValueOnce(
      new Promise<SaveResult>(() => undefined),
    )
    renderFocusBoard([nsx])

    // Act
    act(() => screen.getByRole('button', { name: /^Start/ }).click())
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Assert
    expect(cardsIn('Now')).toEqual(['laststance/nsx'])
    expect(toast.warning).toHaveBeenCalledWith(
      'Could not confirm that the change was saved',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Reload page' }),
      }),
    )
  })

  test('the focus follows a card that a button moved, and one that came back', async () => {
    // Arrange
    const user = userEvent.setup()
    const answer = Promise.withResolvers<SaveResult>()
    saveRepositoryPortfolio.mockReturnValueOnce(answer.promise)
    renderFocusBoard([nsx, gitbox])

    // Act + Assert: into Now
    await press(user, 'Start laststance/nsx')
    expect(
      screen.getByRole('button', { name: 'Polish laststance/nsx' }),
    ).toHaveFocus()

    // Act + Assert: back into Later
    await act(async () => answer.resolve({ success: false, error: 'No.' }))
    expect(
      screen.getByRole('button', { name: 'Start laststance/nsx' }),
    ).toHaveFocus()
  })

  test('the focus goes to the search when a move hides the card', async () => {
    // Arrange: the search finds the stage
    const user = userEvent.setup()
    renderFocusBoard([nsx], { address: '/focus?q=someday' })

    // Act
    await press(user, 'Start laststance/nsx')

    // Assert
    expect(cardsIn('Now')).toEqual([])
    expect(
      screen.getByRole('searchbox', { name: 'Search repositories' }),
    ).toHaveFocus()
  })

  test('six in Now is one over the limit, also while a search hides them', async () => {
    // Arrange + Act
    renderFocusBoard(ACTIVE_REPOSITORIES, { address: '/focus?q=laststance/a' })

    // Assert
    expect(cardsIn('Now')).toEqual(['laststance/a'])
    expect(within(column('Now')).getByText('6 / 5')).toBeVisible()
    expect(
      screen.getByText(
        'Now is 1 over the limit. Move 1 repository to Waiting or Later.',
      ),
    ).toBeVisible()
  })

  test('five in Now is within the limit', () => {
    // Arrange + Act
    renderFocusBoard(ACTIVE_REPOSITORIES.slice(0, 5))

    // Assert
    expect(within(column('Now')).getByText('5 / 5')).toBeVisible()
    expect(screen.queryByText(/over the limit/)).not.toBeInTheDocument()
  })

  test('a repository on no board leaves when its stage is Inbox again', async () => {
    // Arrange
    const user = userEvent.setup()
    renderFocusBoard([nsx, skills], {
      address: '/focus?repo=laststance/skills',
    })
    const panel = screen.getByRole('dialog', { name: 'laststance/skills' })

    // Act
    await user.click(
      within(panel).getByRole('combobox', {
        name: 'Stage of laststance/skills',
      }),
    )
    await user.click(screen.getByRole('option', { name: 'Inbox' }))
    await user.click(within(panel).getByRole('button', { name: 'Close' }))

    // Assert
    expect(cardsIn('Now')).toEqual([])
    expect(cardsIn('Later')).toEqual(['laststance/nsx'])
  })

  test('narrows to one priority and says when a column has no match', () => {
    // Arrange + Act
    renderFocusBoard(
      [nsx, buildRepository({ ...gitbox, priority: 'High' }), skills],
      { address: '/focus?priority=High' },
    )

    // Assert
    expect(cardsIn('Later')).toEqual(['laststance/gitbox'])
    expect(
      within(column('Now')).getByText('No repository matches.'),
    ).toBeVisible()
    expect(within(column('Now')).getByText('1 / 5')).toBeVisible()
  })

  test('sorts by priority unless the address says otherwise', () => {
    // Arrange
    const repositories = [
      buildRepository({ ...nsx, priority: 'Low' }),
      gitbox,
      buildRepository({
        id: 4,
        name: 'zod',
        stage: 'Paused',
        priority: 'High',
      }),
    ]

    // Act + Assert
    const { unmount } = renderFocusBoard(repositories)
    expect(cardsIn('Later')).toEqual([
      'laststance/zod',
      'laststance/gitbox',
      'laststance/nsx',
    ])
    unmount()
    renderFocusBoard(repositories, { address: '/focus?sort=name' })
    expect(cardsIn('Later')).toEqual([
      'laststance/gitbox',
      'laststance/nsx',
      'laststance/zod',
    ])
  })

  test('guesses no order by attention while the counts are on their way', () => {
    // Arrange + Act
    renderFocusBoard([nsx, gitbox], {
      address: '/focus?sort=needs-attention',
      areCountsHeld: true,
    })

    // Assert
    expect(within(column('Later')).getByText('Loading counts…')).toBeVisible()
    expect(cardsIn('Later')).toEqual([])
    expect(within(column('Now')).getByText('0 / 5')).toBeVisible()
  })

  test('says how many cards are missing because GitHub did not return them', () => {
    // Arrange + Act
    renderFocusBoard([nsx], { leftOutCount: 3 })

    // Assert
    expect(
      screen.getByText(
        '3 cards on your boards are not here: GitHub did not return their repositories.',
      ),
    ).toBeVisible()
  })

  test('leads to Repository Inbox while nothing is here', () => {
    // Arrange + Act
    renderFocusBoard([])

    // Assert
    expect(
      screen.getByRole('link', { name: 'Open Repository Inbox' }),
    ).toHaveAttribute('href', '/inbox')
  })

  describe('data that is too old', () => {
    /** Gives a stage to a repository, as another page does. */
    const saveElsewhere = (
      repositoryId: number,
      stage: 'Active' | 'Inbox',
    ): void =>
      act(() => {
        const save = {
          saveId: `save-${repositoryId}`,
          repositoryIds: [repositoryId],
          change: { stage },
        }
        store.dispatch(portfolioSaveStarted(save))
        store.dispatch(portfolioSaveStored({ ...save, savedAt: AFTER_LOAD }))
      })

    test('asks the server again when a repository it was not sent got a stage', () => {
      // Arrange
      renderFocusBoard([nsx])

      // Act
      saveElsewhere(99, 'Active')

      // Assert
      expect(refresh).toHaveBeenCalledTimes(1)
    })

    test('asks nothing for a repository it has, or one that went to Inbox', () => {
      // Arrange
      renderFocusBoard([nsx])

      // Act
      saveElsewhere(1, 'Active')
      saveElsewhere(99, 'Inbox')

      // Assert
      expect(refresh).not.toHaveBeenCalled()
      expect(cardsIn('Now')).toEqual(['laststance/nsx'])
    })

    test('newer data in open details is not undone by a save of the other field', async () => {
      // Arrange: the details were opened with the old priority
      const user = userEvent.setup()
      const openWorkById = Promise.resolve({})
      const renderPortfolio = (
        repository: PortfolioRepository,
        loadedAt = 0,
      ) => (
        <Provider store={store}>
          <FocusBoard
            portfolio={{ repositories: [repository], openWorkById, loadedAt }}
            leftOutCount={0}
          />
        </Provider>
      )
      window.history.replaceState(null, '', '/focus?repo=laststance/nsx')
      const { rerender } = render(renderPortfolio(nsx))

      // Act: another tab made it High, and the page was sent again
      rerender(renderPortfolio({ ...nsx, priority: 'High' }, LOADED_AT))
      await user.type(
        screen.getByRole('textbox', { name: 'Next action' }),
        'Ship it',
      )
      await press(user, 'Save')

      // Assert
      expect(saveRepositoryPortfolio.mock.calls).toEqual([
        [[1], { nextAction: 'Ship it' }],
      ])
    })

    test('asks the server again when Back shows an answer a second time', () => {
      // Arrange
      const { unmount } = renderFocusBoard([nsx])
      expect(refresh).not.toHaveBeenCalled()
      unmount()

      // Act
      renderFocusBoard([nsx])

      // Assert
      expect(refresh).toHaveBeenCalledTimes(1)
    })
  })

  describe('Compare', () => {
    const pick = async (user: UserEvent, name: string): Promise<void> =>
      user.click(
        screen.getByRole('checkbox', { name: `Compare laststance/${name}` }),
      )

    test('opens from two on and shows the values of the cards', async () => {
      // Arrange
      const user = userEvent.setup()
      renderFocusBoard([
        buildRepository({
          ...nsx,
          priority: 'High',
          nextAction: 'Write the README',
          openWork: { status: 'known', issues: 4, pullRequests: 1 },
          card: {
            id: 'card-1',
            boardId: 'board-1',
            boardName: 'Laststance',
            owner: 'laststance',
            name: 'nsx',
          },
          v1Plan: {
            definition: 'Runs a script.',
            steps: [
              { text: 'README', done: true },
              { text: 'CI', done: false },
            ],
            proofUrl: null,
            releaseUrl: null,
            approvedAt: null,
            doneAt: null,
          },
        }),
        skills,
      ])

      // Act
      await pick(user, 'nsx')
      expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()
      await pick(user, 'skills')
      await user.click(screen.getByRole('button', { name: 'Compare' }))

      // Assert: line by line, the first repository beside the second
      const cells = within(
        screen.getByRole('dialog', { name: 'Compare repositories' }),
      )
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
      expect(cells).toEqual([
        'Someday',
        'Active',
        'High',
        'Normal',
        'Write the README',
        'No next action',
        'Health: Review',
        'Health: Review',
        'Pushed 1d ago',
        'Pushed 1d ago',
        '4 issues · 1 PR',
        '0 issues · 0 PRs',
        '1 of 2 steps done',
        'On no board',
      ])
    })

    test('takes three, and what is picked survives a search and a move', async () => {
      // Arrange
      const user = userEvent.setup()
      renderFocusBoard(ACTIVE_REPOSITORIES.slice(0, 4))

      // Act
      await pick(user, 'a')
      await pick(user, 'b')
      await pick(user, 'c')

      // Assert
      expect(
        screen.getByRole('checkbox', { name: 'Compare laststance/d' }),
      ).toBeDisabled()
      await press(user, 'Polish laststance/a')
      await user.type(
        screen.getByRole('searchbox', { name: 'Search repositories' }),
        'laststance/d',
      )
      expect(screen.getAllByText('3 of 3 picked')[0]).toBeInTheDocument()

      // Act: letting one go makes room again
      await user.clear(
        screen.getByRole('searchbox', { name: 'Search repositories' }),
      )
      await pick(user, 'b')
      expect(
        screen.getByRole('checkbox', { name: 'Compare laststance/d' }),
      ).toBeEnabled()
    })

    test('lets go of a repository that is archived, so another one can be picked', async () => {
      // Arrange
      const user = userEvent.setup()
      renderFocusBoard(ACTIVE_REPOSITORIES.slice(0, 4))
      await pick(user, 'a')
      await pick(user, 'b')
      await pick(user, 'c')

      // Act
      await press(user, 'Details of laststance/a')
      const panel = screen.getByRole('dialog', { name: 'laststance/a' })
      await user.click(
        within(panel).getByRole('combobox', {
          name: 'Stage of laststance/a',
        }),
      )
      await user.click(screen.getByRole('option', { name: 'Archived' }))
      await user.click(within(panel).getByRole('button', { name: 'Close' }))

      // Assert
      expect(
        screen.getByRole('checkbox', { name: 'Compare laststance/d' }),
      ).toBeEnabled()
    })

    test('Clear lets all go and leaves the focus on the last one', async () => {
      // Arrange
      const user = userEvent.setup()
      renderFocusBoard([nsx, gitbox])
      await pick(user, 'gitbox')
      await pick(user, 'nsx')

      // Act
      await press(user, 'Clear')

      // Assert
      expect(
        screen.getByRole('checkbox', { name: 'Compare laststance/nsx' }),
      ).toHaveFocus()
      expect(
        screen.getByRole('checkbox', { name: 'Compare laststance/nsx' }),
      ).not.toBeChecked()
      expect(
        screen.queryByRole('button', { name: 'Compare' }),
      ).not.toBeInTheDocument()
    })
  })
})
