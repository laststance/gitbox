/**
 * Unit Tests: loading the pages that ask for the repositories on a board
 *
 * Focus Board and Project Cockpit pass a filter: only what it accepts is
 * listed and counted, and a card whose repository the catalog lacks is looked
 * up on GitHub, so no card goes missing without a word.
 *
 * @see src/lib/portfolio/load-portfolio.ts
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import type * as GitHubApi from '@/lib/github/github-api'
import {
  loadPortfolio,
  type PortfolioLoad,
} from '@/lib/portfolio/load-portfolio'
import type { GitHubRepository } from '@/lib/types/github'

type GetRepository = (
  token: string,
  reference: { id: number } | { owner: string; name: string },
) => Promise<unknown>

const harness = vi.hoisted(() => {
  /** What each table answers. */
  const rows: { repocard?: unknown[]; repository_portfolio?: unknown[] } = {}
  const catalog: unknown[] = []
  return {
    rows,
    catalog,
    getRepository: vi.fn<GetRepository>(),
    readOpenWorkCounts:
      vi.fn<(token: string, nodeIds: string[]) => Promise<object>>(),
  }
})

vi.mock('@/lib/auth/require-claims', () => ({
  requireClaims: async () => ({
    claims: { sub: 'user-1' },
    supabase: {
      from: (table: keyof typeof harness.rows) => {
        const query = {
          select: () => query,
          eq: () => query,
          order: () => query,
          range: async () => ({ data: harness.rows[table] ?? [], error: null }),
        }
        return query
      },
    },
  }),
}))
vi.mock('@/lib/github/github-api', async (importOriginal) => ({
  ...(await importOriginal<typeof GitHubApi>()),
  getGitHubToken: async () => 'fake-token',
}))
vi.mock('@/lib/github/repository-catalog', () => ({
  getCachedGitHubRepositoryCatalog: async () => ({
    repositories: harness.catalog,
  }),
  getCachedGitHubRepository: harness.getRepository,
  getGitHubCatalogErrorStatus: () => null,
}))
vi.mock('@/lib/github/open-work-counts', () => ({
  readOpenWorkCounts: harness.readOpenWorkCounts,
}))
vi.mock('@/lib/github/default-branches', () => ({
  readDefaultBranches: async () => ({}),
}))
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: () => ({ allowed: true }),
}))

function buildGitHubRepository(id: number, fullName: string): GitHubRepository {
  const [owner = '', name = ''] = fullName.split('/')
  return {
    id,
    node_id: `R_${id}`,
    name,
    full_name: fullName,
    owner: { login: owner, avatar_url: '' },
    description: null,
    stargazers_count: 0,
    language: null,
    topics: [],
    visibility: 'public',
    updated_at: '2026-12-20T00:00:00Z',
    pushed_at: '2026-12-26T12:00:00Z',
    homepage: null,
    fork: false,
    archived: false,
  }
}

function buildCard(id: string, fullName: string, gitHubId: number | null) {
  const [repo_owner = '', repo_name = ''] = fullName.split('/')
  return {
    id,
    repo_owner,
    repo_name,
    github_repo_id: gitHubId,
    board: { id: 'board-1', name: 'Work', position: 0 },
    projectinfo: null,
  }
}

/** The filter of Project Cockpit. */
async function loadOnBoards(): Promise<
  Extract<PortfolioLoad, { status: 'ready' }>
> {
  const load = await loadPortfolio(({ cards }) => cards.length > 0)
  if (load.status !== 'ready') throw new Error(`Not ready: ${load.status}`)
  return load
}

describe('loadPortfolio for the repositories on a board', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    harness.rows = {}
    harness.catalog = [
      buildGitHubRepository(1, 'laststance/gitbox'),
      buildGitHubRepository(2, 'laststance/nsx'),
    ]
    harness.getRepository.mockResolvedValue(null)
    harness.readOpenWorkCounts.mockResolvedValue({})
  })

  test('lists and counts the repositories with a card, and no other', async () => {
    // Arrange
    harness.rows.repocard = [buildCard('card-1', 'laststance/gitbox', 1)]

    // Act
    const { portfolio, cardsWithoutRepository } = await loadOnBoards()

    // Assert
    expect(portfolio.repositories.map(({ fullName }) => fullName)).toEqual([
      'laststance/gitbox',
    ])
    expect(harness.readOpenWorkCounts).toHaveBeenCalledExactlyOnceWith(
      'fake-token',
      ['R_1'],
    )
    expect(cardsWithoutRepository).toEqual([])
    expect(harness.getRepository).not.toHaveBeenCalled()
  })

  test('the filter reads the stage the user gave a repository on no board', async () => {
    // Arrange
    harness.rows.repository_portfolio = [
      {
        github_repo_id: 2,
        stage: 'Active',
        priority: 'Normal',
        next_action: '',
      },
    ]

    // Act
    const load = await loadPortfolio(
      ({ cards, stage }) => cards.length > 0 || stage !== 'Inbox',
    )

    // Assert
    expect(load).toMatchObject({
      portfolio: {
        repositories: [
          { fullName: 'laststance/nsx', stage: 'Active', cards: [] },
        ],
      },
    })
  })

  test('asks once for a card whose repository has a stage: without an answer it is not on no board', async () => {
    // Arrange: only the first request fails
    harness.rows.repocard = [buildCard('card-1', 'octocat/hello-world', 42)]
    harness.rows.repository_portfolio = [
      {
        github_repo_id: 42,
        stage: 'Active',
        priority: 'Normal',
        next_action: '',
      },
    ]
    harness.getRepository
      .mockRejectedValueOnce(new Error('502'))
      .mockResolvedValue(buildGitHubRepository(42, 'octocat/hello-world'))

    // Act
    const load = await loadPortfolio(
      ({ cards, stage }) => cards.length > 0 || stage !== 'Inbox',
    )

    // Assert
    expect(load).toMatchObject({
      portfolio: { repositories: [] },
      cardsWithoutRepository: [{ id: 'card-1' }],
    })
  })

  test('a repository of somebody else keeps its place after its card was removed', async () => {
    // Arrange: it is in no catalog, and Inbox is no reason to ask for one
    const entry = { priority: 'Normal', next_action: '' }
    harness.rows.repository_portfolio = [
      { ...entry, github_repo_id: 42, stage: 'Active' },
      { ...entry, github_repo_id: 43, stage: 'Inbox' },
    ]
    harness.getRepository.mockResolvedValue(
      buildGitHubRepository(42, 'octocat/hello-world'),
    )

    // Act
    const load = await loadPortfolio(
      ({ cards, stage }) => cards.length > 0 || stage !== 'Inbox',
    )

    // Assert
    expect(load).toMatchObject({
      portfolio: {
        repositories: [
          { fullName: 'octocat/hello-world', stage: 'Active', cards: [] },
        ],
      },
    })
    expect(harness.getRepository).toHaveBeenCalledExactlyOnceWith(
      'fake-token',
      { id: 42 },
    )
    expect(harness.readOpenWorkCounts).toHaveBeenCalledExactlyOnceWith(
      'fake-token',
      ['R_42'],
    )
  })

  test('a card with a public repository of somebody else is listed and counted', async () => {
    // Arrange
    harness.rows.repocard = [buildCard('card-1', 'octocat/hello-world', 99)]
    harness.getRepository.mockResolvedValue(
      buildGitHubRepository(99, 'octocat/hello-world'),
    )

    // Act
    const { portfolio } = await loadOnBoards()

    // Assert
    expect(harness.getRepository).toHaveBeenCalledExactlyOnceWith(
      'fake-token',
      { id: 99 },
    )
    expect(portfolio.repositories).toMatchObject([
      { id: 99, fullName: 'octocat/hello-world', cards: [{ id: 'card-1' }] },
    ])
    expect(harness.readOpenWorkCounts).toHaveBeenCalledWith('fake-token', [
      'R_99',
    ])
  })

  test('a card without a GitHub id finds its repository under the new name', async () => {
    // Arrange: GitHub answers the old name with the repository of today
    harness.rows.repocard = [buildCard('card-1', 'laststance/old-name', null)]
    harness.getRepository.mockResolvedValue(
      buildGitHubRepository(2, 'laststance/nsx'),
    )

    // Act
    const { portfolio, cardsWithoutRepository } = await loadOnBoards()

    // Assert
    expect(harness.getRepository).toHaveBeenCalledExactlyOnceWith(
      'fake-token',
      { owner: 'laststance', name: 'old-name' },
    )
    expect(portfolio.repositories).toMatchObject([
      {
        id: 2,
        fullName: 'laststance/nsx',
        cards: [{ id: 'card-1', owner: 'laststance', name: 'old-name' }],
      },
    ])
    expect(cardsWithoutRepository).toEqual([])
  })

  // Value: protects=a repository on several boards is one entry that knows every card, in the order of /boards; fails_when=it is listed twice, a card is lost, or the order is that of the read; why_new=a repository can be on several boards; seam=the database is a stand-in; no_claim=what the pages show of it
  test('the cards of one repository show it once, in the order of the boards, and one without an id last', async () => {
    // Arrange: read by id. The last one is from before a rename, and finds the
    // note of the repository that has its name now
    const onBoard = (
      card: ReturnType<typeof buildCard>,
      name: string,
      position: number,
    ) => ({ ...card, board: { id: `board-${name}`, name, position } })
    harness.rows.repocard = [
      {
        ...onBoard(buildCard('card-a', 'laststance/nsx', 2), 'Work', 2),
        projectinfo: {
          github_repo_id: 2,
          note: '[{"type":"p","children":[{"text":"The one note"}]}]',
          links: [],
        },
      },
      onBoard(buildCard('card-b', 'laststance/nsx', 2), 'Inbox', 0),
      {
        ...onBoard(
          buildCard('card-c', 'laststance/old-name', null),
          'Later',
          1,
        ),
        projectinfo: { github_repo_id: 99, note: 'Not mine', links: [] },
      },
    ]
    harness.getRepository.mockResolvedValue(
      buildGitHubRepository(2, 'laststance/nsx'),
    )

    // Act
    const { portfolio, cardsWithoutRepository } = await loadOnBoards()

    // Assert
    expect(portfolio.repositories).toHaveLength(1)
    expect(portfolio.repositories[0]?.cards.map(({ id }) => id)).toEqual([
      'card-b',
      'card-a',
      'card-c',
    ])
    expect(portfolio.repositories[0]?.note).toBe('The one note')
    expect(cardsWithoutRepository).toEqual([])
  })

  test.each([
    ['GitHub does not know', async () => null],
    [
      'GitHub gives no answer about',
      async () => {
        throw new Error('GitHub catalog request failed with status 502')
      },
    ],
  ])('a card whose repository %s is named apart', async (_, answer) => {
    // Arrange
    harness.rows.repocard = [
      buildCard('card-1', 'laststance/gitbox', 1),
      buildCard('card-2', 'laststance/deleted', 77),
    ]
    harness.getRepository.mockImplementation(answer)

    // Act
    const { portfolio, cardsWithoutRepository } = await loadOnBoards()

    // Assert
    expect(portfolio.repositories.map(({ id }) => id)).toEqual([1])
    expect(cardsWithoutRepository).toEqual([
      {
        id: 'card-2',
        boardId: 'board-1',
        boardName: 'Work',
        owner: 'laststance',
        name: 'deleted',
      },
    ])
  })

  test('Repository Inbox lists the catalog and asks for no card', async () => {
    // Arrange
    harness.rows.repocard = [buildCard('card-1', 'octocat/hello-world', 99)]

    // Act
    const load = await loadPortfolio()

    // Assert
    expect(load).toMatchObject({
      portfolio: { repositories: [{ id: 1 }, { id: 2 }] },
      cardsWithoutRepository: [],
    })
    expect(harness.getRepository).not.toHaveBeenCalled()
  })
})
