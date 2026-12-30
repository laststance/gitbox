/**
 * Component Tests: Repository Inbox
 *
 * The list, its views, the selection and the details panel, with the Server
 * Action replaced. What only a browser can show (layout, the stream of the
 * counts, a reload) is in e2e/logged-in/repository-inbox.spec.ts, and so is
 * what takes more than 50 rows: drawing them here takes seconds on CI.
 *
 * @see src/components/Portfolio/RepositoryInbox.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent, {
  PointerEventsCheckLevel,
  type UserEvent,
} from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { RepositoryInbox } from '@/components/Portfolio/RepositoryInbox'
import { saveRepositoryPortfolio } from '@/lib/actions/repository-portfolio'
import type {
  DefaultBranchById,
  OpenWorkById,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import portfolioReducer from '@/lib/redux/slices/portfolioSlice'
import {
  buildRepository,
  toDefaultBranches,
} from '@/tests/unit/portfolio-repository'

vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  unstable_isUnrecognizedActionError: () => false,
}))
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

const LOADED_AT = 1_798_380_000_000

/** Renders the page at an address. */
function renderInbox(
  repositories: PortfolioRepository[],
  {
    address = '/inbox',
    openWorkById = Promise.resolve(toCounts(repositories)),
    defaultBranchById = Promise.resolve(toDefaultBranches(repositories)),
  }: {
    address?: string
    openWorkById?: Promise<OpenWorkById>
    defaultBranchById?: Promise<DefaultBranchById>
  } = {},
): { user: UserEvent } {
  window.history.replaceState(null, '', address)
  render(
    <Provider
      store={configureStore({ reducer: { portfolio: portfolioReducer } })}
    >
      <RepositoryInbox
        portfolio={{
          repositories,
          openWorkById,
          defaultBranchById,
          loadedAt: LOADED_AT,
        }}
      />
    </Provider>,
  )
  // The check for `pointer-events` asks for the style of every ancestor before
  // each press: with 50 rows that is most of the time of a test
  return {
    user: userEvent.setup({
      pointerEventsCheck: PointerEventsCheckLevel.Never,
    }),
  }
}

/** The counts the repositories of a test hold, as the server streams them. */
function toCounts(repositories: PortfolioRepository[]): OpenWorkById {
  return Object.fromEntries(
    repositories.flatMap(({ id, openWork, lastPush }) =>
      openWork.status === 'known' ? [[id, { openWork, lastPush }]] : [],
    ),
  )
}

function buildRepositories(count: number): PortfolioRepository[] {
  return Array.from({ length: count }, (_, index) =>
    buildRepository({
      id: index + 1,
      name: `repo-${String(index + 1).padStart(4, '0')}`,
      lastPush: {
        at: new Date(LOADED_AT - (index + 1) * 60_000).toISOString(),
        hoursAgo: 0,
      },
    }),
  )
}

const rows = (): HTMLElement[] =>
  within(screen.getByRole('list', { name: 'Repositories' })).queryAllByRole(
    'listitem',
  )
const rowNames = (): (string | null)[] =>
  screen
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent)

/**
 * Opens a menu of the page and picks an option. By label and by text: a query
 * by role computes the accessible name of everything in 50 rows.
 */
async function choose(
  user: UserEvent,
  menuName: string,
  optionName: string,
): Promise<void> {
  // The last one: the details panel repeats the stage of its row
  const menus = screen.getAllByLabelText(menuName)
  await user.click(menus[menus.length - 1]!)
  await user.click(
    await screen.findByText(optionName, { selector: '[role="option"] *' }),
  )
}

describe('Repository Inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(saveRepositoryPortfolio).mockImplementation(
      async (_ids, change) => ({
        success: true,
        data: { change, savedAt: LOADED_AT + 1 },
      }),
    )
  })

  describe('the list', () => {
    test('starts with the repositories without a stage, and says how many have one', async () => {
      // Act
      renderInbox([
        buildRepository({ id: 1, name: 'nsx' }),
        buildRepository({ id: 2, name: 'gitbox', stage: 'Active' }),
        buildRepository({ id: 3, name: 'corelive', stage: 'Done' }),
      ])

      // Assert
      expect(rowNames()).toEqual(['laststance/nsx'])
      expect(screen.getByText('2 of 3 out of Inbox')).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'All repositories 3' }),
      ).toBeVisible()
    })

    test('a row whose count is missing says so and shows no number', async () => {
      // Act
      renderInbox(
        [
          buildRepository({ id: 1, name: 'nsx' }),
          buildRepository({ id: 2, name: 'gitbox' }),
        ],
        {
          openWorkById: Promise.resolve({
            1: {
              openWork: { status: 'known', issues: 1, pullRequests: 0 },
              lastPush: null,
            },
          }),
        },
      )

      // Assert
      expect(await screen.findByText('Counts unavailable')).toBeVisible()
      expect(screen.getByText('1 issue · 0 PRs')).toBeVisible()
      expect(
        screen.getByText(/Counts unavailable for 1 repository/),
      ).toBeVisible()
    })

    test('while the counts are on their way, the list is there and Needs attention waits', async () => {
      // Arrange
      const { promise, resolve } = Promise.withResolvers<OpenWorkById>()
      const { user } = renderInbox(
        [
          buildRepository({ id: 1, name: 'nsx' }),
          buildRepository({ id: 2, name: 'gitbox' }),
        ],
        { openWorkById: promise },
      )
      const namesBeforeCounts = rowNames()

      // Act
      await user.click(
        screen.getByRole('button', {
          name: /Needs attention.*Loading counts…/,
        }),
      )
      const textWhileWaiting = screen.getByRole('status').textContent
      await act(async () =>
        resolve({
          2: {
            openWork: { status: 'known', issues: 4, pullRequests: 0 },
            lastPush: { at: '2026-12-27T09:00:00Z', hoursAgo: 3 },
          },
        }),
      )

      // Assert
      expect(namesBeforeCounts).toEqual(['laststance/gitbox', 'laststance/nsx'])
      expect(textWhileWaiting).toBe('Loading counts…')
      expect(rowNames()).toEqual(['laststance/gitbox'])
    })

    test('failing CI alone brings a repository into Needs attention, which waits for CI too', async () => {
      // Arrange: nothing else is open about either of them
      const { promise, resolve } = Promise.withResolvers<DefaultBranchById>()
      const nsx = buildRepository({ id: 1, name: 'nsx' })
      const gitbox = buildRepository({
        id: 2,
        name: 'gitbox',
        defaultBranch: {
          status: 'known',
          ci: 'failing',
          lastHumanCommit: {
            status: 'found',
            at: '2026-12-26T12:00:00Z',
            hoursAgo: 24,
          },
        },
      })
      const { user } = renderInbox([nsx, gitbox], {
        defaultBranchById: promise,
      })
      expect(await screen.findAllByText('0 issues · 0 PRs')).toHaveLength(2)

      // Act
      await user.click(
        screen.getByRole('button', {
          name: /Needs attention.*Loading counts…/,
        }),
      )
      const textWhileWaiting = screen.getByRole('status').textContent
      await act(async () => resolve(toDefaultBranches([nsx, gitbox])))

      // Assert
      expect(textWhileWaiting).toBe('Loading counts…')
      expect(rowNames()).toEqual(['laststance/gitbox'])
      expect(
        screen.getByRole('button', { name: 'Needs attention 1' }),
      ).toBeVisible()
    })

    test('a selection made before the counts arrive is kept', async () => {
      // Arrange
      const { promise, resolve } = Promise.withResolvers<OpenWorkById>()
      const { user } = renderInbox([buildRepository({ id: 1, name: 'nsx' })], {
        openWorkById: promise,
      })
      await user.click(
        screen.getByRole('checkbox', { name: 'Select laststance/nsx' }),
      )

      // Act
      await act(async () => resolve({}))

      // Assert
      expect(screen.getByText('1 selected')).toBeVisible()
    })
  })

  describe('an empty list', () => {
    test('says that nothing is in Inbox and leads to all repositories', async () => {
      // Arrange
      const { user } = renderInbox([
        buildRepository({ id: 1, name: 'nsx', stage: 'Active' }),
      ])
      const message = screen.getByText(
        'Nothing is in Inbox. Every repository has a stage.',
      )
      const wasMessageShown = message.isConnected

      // Act
      await user.click(
        screen.getByRole('button', { name: 'Show all repositories' }),
      )

      // Assert
      expect(wasMessageShown).toBe(true)
      expect(rowNames()).toEqual(['laststance/nsx'])
    })

    test('says that nothing matches a search, and "Show all repositories" clears it', async () => {
      // Arrange
      const { user } = renderInbox([buildRepository({ id: 1, name: 'nsx' })], {
        address: '/inbox?q=zebra&filter=forks',
      })
      const wasMessageShown = screen.getByText(
        'No repository matches.',
      ).isConnected

      // Act
      await user.click(
        screen.getByRole('button', { name: 'Show all repositories' }),
      )

      // Assert
      expect(wasMessageShown).toBe(true)
      expect(rowNames()).toEqual(['laststance/nsx'])
      expect(
        screen.getByRole('searchbox', { name: 'Search repositories' }),
      ).toHaveValue('')
    })

    test('an account without a repository is told so and gets no button', () => {
      // Act
      renderInbox([])

      // Assert
      expect(
        screen.getByText('GitHub lists no repository for your account.'),
      ).toBeVisible()
      expect(
        screen.queryByRole('button', { name: 'Show all repositories' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('a new stage in a row', () => {
    test('takes the repository out of Inbox at once, and the focus goes to the next row', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<
          Awaited<ReturnType<typeof saveRepositoryPortfolio>>
        >()
      vi.mocked(saveRepositoryPortfolio).mockReturnValue(answer.promise)
      const { user } = renderInbox(buildRepositories(3))

      // Act
      await choose(user, 'Stage of laststance/repo-0002', 'Active')

      // Assert
      expect(rowNames()).toEqual([
        'laststance/repo-0001',
        'laststance/repo-0003',
      ])
      expect(
        screen.getByRole('combobox', { name: 'Stage of laststance/repo-0003' }),
      ).toHaveFocus()
      expect(saveRepositoryPortfolio).toHaveBeenCalledExactlyOnceWith([2], {
        stage: 'Active',
      })

      // Saves are sent one after another: without an answer to this one, those
      // of the other tests would wait for ever
      answer.resolve({ success: false, error: 'Refused' })
      await waitFor(() => expect(rows()).toHaveLength(3))
    })

    test('picked with Enter does not press the control that gets the focus next', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(2))
      const pickActiveWithEnter = async (repository: string): Promise<void> => {
        screen.getByRole('combobox', { name: `Stage of ${repository}` }).focus()
        await user.keyboard('{Enter}')
        await screen.findByRole('option', { name: 'Active' })
        await user.keyboard('Act')
        await waitFor(() =>
          expect(screen.getByRole('option', { name: 'Active' })).toHaveFocus(),
        )
        await user.keyboard('{Enter}')
      }

      // Act: the next row takes the focus, then the button of the empty list
      await pickActiveWithEnter('laststance/repo-0001')
      const isNextMenuOpen = screen.queryByRole('listbox') !== null
      await pickActiveWithEnter('laststance/repo-0002')

      // Assert
      expect(isNextMenuOpen).toBe(false)
      expect(
        screen.getByRole('button', { name: 'Show all repositories' }),
      ).toHaveFocus()
      expect(window.location.search).toBe('')
    })

    test('of the last row in Inbox puts the focus on the way to the others', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(1))

      // Act
      await choose(user, 'Stage of laststance/repo-0001', 'Done')

      // Assert
      expect(
        screen.getByText('Nothing is in Inbox. Every repository has a stage.'),
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Show all repositories' }),
      ).toHaveFocus()
    })
  })

  describe('the selection', () => {
    const selectAll = (): HTMLElement =>
      screen.getByLabelText('Select all matching repositories')

    test('leaves the focus on the page when the rows leave with it', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3))
      await user.click(
        screen.getByRole('checkbox', { name: 'Select laststance/repo-0002' }),
      )

      // Act
      await choose(user, 'Move selected to', 'Someday')

      // Assert
      expect(rows()).toHaveLength(2)
      await waitFor(() => expect(selectAll()).toHaveFocus())
    })

    test('made in another view while a move is on its way is kept', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<
          Awaited<ReturnType<typeof saveRepositoryPortfolio>>
        >()
      vi.mocked(saveRepositoryPortfolio).mockReturnValueOnce(answer.promise)
      const { user } = renderInbox(buildRepositories(3))
      await user.click(selectAll())
      await choose(user, 'Move selected to', 'Maintenance')

      // Act
      await user.click(screen.getByRole('button', { name: 'Maintenance 3' }))
      await user.click(
        screen.getByRole('checkbox', { name: 'Select laststance/repo-0002' }),
      )
      const textBeforeAnswer = screen.getByText('1 selected').textContent
      await act(async () =>
        answer.resolve({
          success: true,
          data: { change: { stage: 'Maintenance' }, savedAt: LOADED_AT + 1 },
        }),
      )

      // Assert
      expect(textBeforeAnswer).toBe('1 selected')
      expect(screen.getByText('1 selected')).toBeVisible()
    })

    test('is still there after a refused move, so it can be tried again', async () => {
      // Arrange
      vi.mocked(saveRepositoryPortfolio).mockResolvedValue({
        success: false,
        error: 'Refused',
      })
      const { user } = renderInbox(buildRepositories(3))
      await user.click(selectAll())

      // Act
      await choose(user, 'Move selected to', 'Done')

      // Assert
      expect(await screen.findByText('3 selected')).toBeVisible()
      expect(rows()).toHaveLength(3)
    })

    test('ends after a move in a view the repositories stay in, with the focus in the bar', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3), {
        address: '/inbox?view=all',
      })
      await user.click(
        screen.getByRole('checkbox', { name: 'Select laststance/repo-0002' }),
      )

      // Act
      await choose(user, 'Move selected to', 'Done')

      // Assert
      await waitFor(() =>
        expect(screen.getByText('3 repositories')).toBeVisible(),
      )
      expect(
        screen.queryByRole('combobox', { name: 'Move selected to' }),
      ).not.toBeInTheDocument()
      await waitFor(() => expect(selectAll()).toHaveFocus())
    })

    test('shows neither all nor none while some rows are selected, and Clear empties it', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3))
      await user.click(
        screen.getByRole('checkbox', { name: 'Select laststance/repo-0001' }),
      )
      const stateWithOne = selectAll().getAttribute('aria-checked')

      // Act
      await user.click(screen.getByRole('button', { name: 'Clear' }))

      // Assert
      expect(stateWithOne).toBe('mixed')
      expect(selectAll()).not.toBeChecked()
      expect(selectAll()).toHaveFocus()
      expect(screen.getByText('3 repositories')).toBeVisible()
    })

    test.each<[string, (user: UserEvent) => Promise<void>]>([
      [
        'view',
        async (user): Promise<void> =>
          user.click(
            screen.getByRole('button', { name: 'All repositories 3' }),
          ),
      ],
      [
        'search',
        async (user): Promise<void> =>
          user.type(
            screen.getByRole('searchbox', { name: 'Search repositories' }),
            'repo',
          ),
      ],
      [
        'filter',
        async (user): Promise<void> => choose(user, 'Filter', 'Public'),
      ],
    ])('is cleared by another %s', async (_name, change) => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3))
      await user.click(selectAll())

      // Act
      await change(user)

      // Assert
      expect(rows()).toHaveLength(3)
      expect(screen.getByText('3 repositories')).toBeVisible()
      expect(selectAll()).not.toBeChecked()
    })

    test('does not come back with the view it was made in', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3))
      await user.click(selectAll())

      // Act
      await user.click(
        screen.getByRole('button', { name: 'All repositories 3' }),
      )
      await user.click(screen.getByRole('button', { name: 'Inbox 3' }))

      // Assert
      expect(selectAll()).not.toBeChecked()
      expect(screen.getByText('3 repositories')).toBeVisible()
    })

    test('stays when only the order changes', async () => {
      // Arrange
      const { user } = renderInbox(buildRepositories(3))
      await user.click(selectAll())

      // Act
      await choose(user, 'Sort', 'Name')

      // Assert
      expect(screen.getByText('3 selected')).toBeVisible()
    })
  })

  describe('search, filter and sort', () => {
    const nsx = buildRepository({
      id: 1,
      name: 'nsx',
      lastPush: { at: '2026-12-27T09:00:00Z', hoursAgo: 3 },
    })
    const gitbox = buildRepository({
      id: 2,
      name: 'gitbox',
      stage: 'Active',
      nextAction: 'Write the release notes',
      lastPush: { at: '2026-12-26T09:00:00Z', hoursAgo: 27 },
    })

    test('the address says what the page shows', () => {
      // Act
      renderInbox([nsx, gitbox], {
        address: '/inbox?view=all&q=release&sort=name&filter=stage-active',
      })

      // Assert
      expect(rowNames()).toEqual(['laststance/gitbox'])
      expect(
        screen.getByRole('button', { name: 'All repositories 2' }),
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        screen.getByRole('searchbox', { name: 'Search repositories' }),
      ).toHaveValue('release')
      expect(screen.getByRole('combobox', { name: 'Sort' })).toHaveTextContent(
        'Name',
      )
      expect(
        screen.getByRole('combobox', { name: 'Filter' }),
      ).toHaveTextContent('Active')
    })

    test('an address with values nobody knows shows the usual page', () => {
      // Act
      renderInbox([nsx, gitbox], {
        address: '/inbox?view=lifecycle&sort=stars&filter=stage-nope',
      })

      // Assert
      expect(rowNames()).toEqual(['laststance/nsx'])
    })

    test('a change of view, search and sort is written to the address', async () => {
      // Arrange
      const { user } = renderInbox([nsx, gitbox])

      // Act
      await user.click(
        screen.getByRole('button', { name: 'All repositories 2' }),
      )
      await user.type(
        screen.getByRole('searchbox', { name: 'Search repositories' }),
        'last',
      )
      await choose(user, 'Sort', 'Name')

      // Assert
      expect(rowNames()).toEqual(['laststance/gitbox', 'laststance/nsx'])
      await waitFor(() =>
        expect(window.location.search).toBe('?view=all&q=last&sort=name'),
      )
    })

    test('another view ends the search and the filter', async () => {
      // Arrange
      const { user } = renderInbox([nsx, gitbox], {
        address: '/inbox?q=zebra&filter=forks&sort=name',
      })

      // Act
      await user.click(
        screen.getByRole('button', { name: 'All repositories 2' }),
      )

      // Assert
      expect(rowNames()).toEqual(['laststance/gitbox', 'laststance/nsx'])
      expect(window.location.search).toBe('?sort=name&view=all')
    })

    test('the order by attention waits for the counts', () => {
      // Act
      renderInbox([nsx, gitbox], {
        address: '/inbox?view=all&sort=needs-attention',
        openWorkById: new Promise(() => undefined),
      })

      // Assert
      expect(screen.getByRole('status')).toHaveTextContent('Loading counts…')
      expect(
        screen.queryByRole('list', { name: 'Repositories' }),
      ).not.toBeInTheDocument()
    })

    test('the filter of a stage looks in all repositories, not in Inbox', async () => {
      // Arrange
      const { user } = renderInbox([nsx, gitbox])

      // Act
      await choose(user, 'Filter', 'Active')

      // Assert
      expect(rowNames()).toEqual(['laststance/gitbox'])
    })

    test('the key / leads to the search field, but not out of a field or a menu', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      const search = screen.getByRole('searchbox', {
        name: 'Search repositories',
      })

      // Act
      await user.keyboard('/')
      const hadFocus = document.activeElement === search
      await user.type(search, 'a/b')
      const typedText = search.getAttribute('value')
      await user.click(screen.getByRole('combobox', { name: 'Sort' }))
      await user.keyboard('/')

      // Assert
      expect(hadFocus).toBe(true)
      expect(typedText).toBe('a/b')
      expect(search).not.toHaveFocus()
    })
  })

  describe('the details', () => {
    const nsx = buildRepository({
      id: 1,
      name: 'nsx',
      nextAction: 'Publish the guide',
      websiteUrl: 'https://nsx.dev/',
      openWork: { status: 'known', issues: 2, pullRequests: 0 },
      cards: [
        {
          id: 'card-1',
          boardId: 'board-1',
          boardName: 'Work',
          owner: 'laststance',
          name: 'nsx',
        },
      ],
      note: 'Ask about the license',
      links: [{ type: 'vercel', url: 'https://nsx.vercel.app/' }],
      v1Plan: {
        definition: 'A user can sign in.',
        steps: [
          { text: 'README.md exists', done: true },
          { text: 'CI passes', done: false },
        ],
        proofUrl: null,
        releaseUrl: null,
        approvedAt: '2026-12-26T09:00:00+00:00',
        doneAt: null,
      },
    })
    const openDetails = async (user: UserEvent): Promise<HTMLElement> => {
      await user.click(
        screen.getByRole('button', { name: 'Details of laststance/nsx' }),
      )
      return screen.findByRole('dialog', { name: 'laststance/nsx' })
    }

    test('show the links, the board, the reasons, the note and the v1 plan', async () => {
      // Arrange
      const { user } = renderInbox([nsx])

      // Act
      const panel = within(await openDetails(user))

      // Assert
      const hrefOf = (name: string): string | null =>
        panel.getByRole('link', { name }).getAttribute('href')
      expect(hrefOf('GitHub')).toBe('https://github.com/laststance/nsx')
      expect(hrefOf('README')).toBe('https://github.com/laststance/nsx#readme')
      expect(hrefOf('Issues')).toBe('https://github.com/laststance/nsx/issues')
      expect(hrefOf('Pull requests')).toBe(
        'https://github.com/laststance/nsx/pulls',
      )
      expect(hrefOf('Website')).toBe('https://nsx.dev/')
      expect(hrefOf('Work')).toBe('/board/board-1?card=card-1')
      expect(hrefOf('Vercel')).toBe('https://nsx.vercel.app/')
      expect(panel.getByText('2 open issues')).toBeVisible()
      expect(panel.getByText('Ask about the license')).toBeVisible()
      expect(panel.getByText('v1 · 1 left')).toBeVisible()
      expect(panel.getByText('CI passes')).toBeVisible()
    })

    // Value: protects=the user finds every place of a repository; fails_when=only the first board is named, or a link leads to the card of another board; why_new=a repository can be on several boards; seam=made-up data; no_claim=none beyond protects
    test('of a repository on two boards lead to the card on each', async () => {
      // Arrange
      const cardOn = (boardId: string, boardName: string) => ({
        id: `card-on-${boardId}`,
        boardId,
        boardName,
        owner: 'laststance',
        name: 'nsx',
      })
      const { user } = renderInbox([
        buildRepository({
          id: 1,
          name: 'nsx',
          cards: [cardOn('board-1', 'Work'), cardOn('board-2', 'This Week')],
        }),
      ])

      // Act
      const panel = within(await openDetails(user))

      // Assert
      expect(panel.getByText(/^On boards/)).toHaveTextContent(
        'On boards Work, This Week',
      )
      expect(panel.getByRole('link', { name: 'Work' })).toHaveAttribute(
        'href',
        '/board/board-1?card=card-on-board-1',
      )
      expect(panel.getByRole('link', { name: 'This Week' })).toHaveAttribute(
        'href',
        '/board/board-2?card=card-on-board-2',
      )
    })

    test('of a repository on no board say so, and show no note, links or plan', async () => {
      // Arrange
      const { user } = renderInbox([buildRepository({ id: 1, name: 'nsx' })])

      // Act
      const panel = within(await openDetails(user))

      // Assert
      expect(panel.getByText('On no board')).toBeVisible()
      expect(panel.queryByText('Note')).not.toBeInTheDocument()
      expect(panel.queryByText('Links')).not.toBeInTheDocument()
      expect(panel.queryByText(/^v1/)).not.toBeInTheDocument()
    })

    test('Escape closes them, and the focus goes back to the button that opened them', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)

      // Act
      await user.keyboard('{Escape}')

      // Assert
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Details of laststance/nsx' }),
        ).toHaveFocus(),
      )
    })

    test('stay open while the new stage takes the row out of Inbox, and close onto the next row', async () => {
      // Arrange
      const other = buildRepository({
        id: 2,
        name: 'gitbox',
        lastPush: { at: '2026-01-01T00:00:00Z', hoursAgo: 9000 },
      })
      const { user } = renderInbox([nsx, other])
      await openDetails(user)

      // Act
      await choose(user, 'Stage of laststance/nsx', 'Polish')
      const isStillOpen = screen.queryByRole('dialog') !== null
      await user.keyboard('{Escape}')

      // Assert
      expect(isStillOpen).toBe(true)
      expect(rowNames()).toEqual(['laststance/gitbox'])
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Details of laststance/gitbox' }),
        ).toHaveFocus(),
      )
    })

    test('keep the key / for themselves', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const close = screen.getByRole('button', { name: 'Close' })
      close.focus()

      // Act
      await user.keyboard('/')

      // Assert
      expect(close).toHaveFocus()
    })

    test('stay open for the Escape that ends the conversion of an input method', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      const panel = await openDetails(user)

      // Act
      fireEvent.keyDown(panel, { key: 'Escape', isComposing: true })
      const isOpenAfterConversion = panel.isConnected
      fireEvent.keyDown(panel, { key: 'Escape' })

      // Assert
      expect(isOpenAfterConversion).toBe(true)
      expect(panel.isConnected).toBe(false)
    })

    test('warn with the color of the counter from 252 characters on', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })
      const replaceWith = async (text: string): Promise<void> => {
        await user.clear(field)
        await user.click(field)
        await user.paste(text)
      }

      // Act
      await replaceWith('x'.repeat(251))
      const classFar = screen.getByText('251/280').className
      await replaceWith('x'.repeat(252))
      const classNear = screen.getByText('252/280').className

      // Assert
      expect(classFar).not.toContain('text-warning')
      expect(classNear).toContain('text-warning')
    })

    test('Save sends only what was changed', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })

      // Act
      await user.clear(field)
      await user.type(field, 'Ship it ')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Assert
      expect(saveRepositoryPortfolio).toHaveBeenCalledExactlyOnceWith([1], {
        nextAction: 'Ship it',
      })
    })

    test('Save without a change sends nothing', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)

      // Act
      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Assert
      expect(saveRepositoryPortfolio).not.toHaveBeenCalled()
    })

    test('a next action that is too long is not sent, and the message stands at the field', async () => {
      // Arrange
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })

      // Act
      await user.clear(field)
      await user.click(field)
      await user.paste('x'.repeat(281))
      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Assert
      expect(saveRepositoryPortfolio).not.toHaveBeenCalled()
      expect(field).toBeInvalid()
      expect(field).toHaveAccessibleDescription(
        '281/280 The next action must be 280 characters or less.',
      )
    })

    test('a refused next action leaves the typed text in the field, still to be saved', async () => {
      // Arrange
      vi.mocked(saveRepositoryPortfolio).mockResolvedValue({
        success: false,
        error: 'Refused',
      })
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })

      // Act
      await user.clear(field)
      await user.type(field, 'Ship it')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Assert
      expect(await screen.findByText('Not saved yet')).toBeVisible()
      expect(field).toHaveValue('Ship it')
    })

    test('stay open while the next action is being saved, so a refusal finds the text there', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<
          Awaited<ReturnType<typeof saveRepositoryPortfolio>>
        >()
      vi.mocked(saveRepositoryPortfolio).mockReturnValueOnce(answer.promise)
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })
      await user.type(field, ' today')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      // Act
      await user.keyboard('{Escape}')
      const statusWhileSaving = screen.getByText('Saving…').textContent
      await act(async () =>
        answer.resolve({ success: false, error: 'Refused' }),
      )

      // Assert
      expect(statusWhileSaving).toBe('Saving…')
      expect(screen.getByText('Not saved yet')).toBeVisible()
      expect(field).toHaveValue('Publish the guide today')
    })

    test('closed before the counts have arrived in Needs attention leave the focus in the search', async () => {
      // Arrange
      const { user } = renderInbox([nsx], {
        address: '/inbox?view=needs-attention&repo=laststance%2Fnsx',
        openWorkById: new Promise(() => undefined),
      })
      await screen.findByRole('dialog', { name: 'laststance/nsx' })

      // Act
      await user.keyboard('{Escape}')

      // Assert
      await waitFor(() =>
        expect(
          screen.getByRole('searchbox', { name: 'Search repositories' }),
        ).toHaveFocus(),
      )
    })

    test('wait for each of two saves, so the refusal of the second finds its text', async () => {
      // Arrange
      const answers = [0, 1].map(() =>
        Promise.withResolvers<
          Awaited<ReturnType<typeof saveRepositoryPortfolio>>
        >(),
      )
      for (const { promise } of answers) {
        vi.mocked(saveRepositoryPortfolio).mockReturnValueOnce(promise)
      }
      const { user } = renderInbox([nsx])
      await openDetails(user)
      const field = screen.getByRole('textbox', { name: 'Next action' })
      const saveButton = screen.getByRole('button', { name: 'Save' })
      await user.type(field, ' today')
      await user.click(saveButton)
      await user.type(field, ' at noon')
      await user.click(saveButton)

      // Act
      await act(async () =>
        answers[0]?.resolve({
          success: true,
          data: {
            change: { nextAction: 'Publish the guide today' },
            savedAt: LOADED_AT + 1,
          },
        }),
      )
      await user.keyboard('{Escape}')
      await act(async () =>
        answers[1]?.resolve({ success: false, error: 'Refused' }),
      )

      // Assert
      expect(field).toHaveValue('Publish the guide today at noon')
      expect(screen.getByText('Not saved yet')).toBeVisible()
    })

    describe('with an unsaved next action', () => {
      const openAndType = async (): Promise<{ user: UserEvent }> => {
        const { user } = renderInbox([nsx])
        await openDetails(user)
        await user.type(
          screen.getByRole('textbox', { name: 'Next action' }),
          ' today',
        )
        return { user }
      }

      test.each<[string, (user: UserEvent) => Promise<void>]>([
        ['Escape', async (user): Promise<void> => user.keyboard('{Escape}')],
        [
          'Close',
          async (user): Promise<void> =>
            user.click(screen.getByRole('button', { name: 'Close' })),
        ],
      ])('%s asks first, and Keep Editing keeps the text', async (_, close) => {
        // Arrange
        const { user } = await openAndType()

        // Act
        await close(user)
        const question = await screen.findByRole('alertdialog', {
          name: 'Discard your changes?',
        })
        await user.click(
          within(question).getByRole('button', { name: 'Keep Editing' }),
        )

        // Assert
        const field = screen.getByRole('textbox', { name: 'Next action' })
        expect(field).toHaveValue('Publish the guide today')
        await waitFor(() => expect(field).toHaveFocus())
      })

      test('the link to the board asks first too', async () => {
        // Arrange
        const { user } = await openAndType()

        // Act
        await user.click(screen.getByRole('link', { name: 'Work' }))

        // Assert
        expect(
          await screen.findByRole('alertdialog', {
            name: 'Discard your changes?',
          }),
        ).toBeVisible()
      })

      test('Discard Changes closes the details and nothing is sent', async () => {
        // Arrange
        const { user } = await openAndType()
        await user.keyboard('{Escape}')

        // Act
        await user.click(
          await screen.findByRole('button', { name: 'Discard Changes' }),
        )

        // Assert
        await waitFor(() =>
          expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        )
        expect(saveRepositoryPortfolio).not.toHaveBeenCalled()
        await waitFor(() =>
          expect(
            screen.getByRole('button', { name: 'Details of laststance/nsx' }),
          ).toHaveFocus(),
        )
      })
    })
  })
})
