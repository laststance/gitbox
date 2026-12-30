/**
 * Unit Tests: loading Repository Inbox
 *
 * Every repository of the catalog, joined with what the user gave it and
 * with the card and the memory it has. The counts are asked for and not
 * awaited, and no error carries the GitHub token.
 *
 * @see src/lib/portfolio/load-portfolio.ts
 */

import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { DefaultBranchFacts } from '@/lib/github/default-branches'
import type { OpenWorkCounts } from '@/lib/github/open-work-counts'
import { loadPortfolio, type Portfolio } from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { checkRateLimit } from '@/lib/rate-limit/check'
import type { GitHubRepository } from '@/lib/types/github'

const NOW = Date.parse('2026-12-27T12:00:00Z')
const USER_ID = '00000000-0000-0000-0000-000000000001'

const harness = vi.hoisted(() => ({
  /** What each table answers, page by page of 1,000 rows. */
  rows: new Map<string, unknown[]>(),
  filters: [] as string[],
  databaseError: null as { message: string } | null,
  getGitHubToken: vi.fn<() => Promise<string | null>>(),
  getCatalog: vi.fn<(token: string) => Promise<unknown>>(),
  readOpenWorkCounts:
    vi.fn<
      (
        token: string,
        nodeIds: string[],
      ) => Promise<Record<number, OpenWorkCounts>>
    >(),
  readDefaultBranches:
    vi.fn<
      (
        token: string,
        nodeIds: string[],
      ) => Promise<Record<number, DefaultBranchFacts>>
    >(),
}))

vi.mock('@/lib/auth/require-claims', () => ({
  requireClaims: async () => ({
    claims: { sub: USER_ID },
    supabase: {
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: (column: string, value: string) => {
            harness.filters.push(`${table}: ${column} = ${value}`)
            return query
          },
          order: () => query,
          range: async (from: number, to: number) => ({
            data: harness.rows.get(table)?.slice(from, to + 1) ?? [],
            error: harness.databaseError,
          }),
        }
        return query
      },
    },
  }),
}))
vi.mock('@/lib/axios-github', () => ({
  getGitHubToken: harness.getGitHubToken,
}))
vi.mock('@/lib/github/repository-catalog', () => ({
  getCachedGitHubRepositoryCatalog: harness.getCatalog,
  getGitHubCatalogErrorStatus: (error: unknown) =>
    error instanceof Error && 'status' in error ? error.status : null,
}))
vi.mock('@/lib/github/open-work-counts', () => ({
  readOpenWorkCounts: harness.readOpenWorkCounts,
}))
vi.mock('@/lib/github/default-branches', () => ({
  readDefaultBranches: harness.readDefaultBranches,
}))
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

function buildGitHubRepository(
  overrides: Partial<GitHubRepository> = {},
): GitHubRepository {
  return {
    id: 7,
    node_id: 'R_7',
    name: 'nsx',
    full_name: 'laststance/nsx',
    owner: { login: 'laststance', avatar_url: '' },
    description: 'Monorepo workspace CLI tool',
    stargazers_count: 0,
    language: 'TypeScript',
    topics: ['cli'],
    visibility: 'public',
    updated_at: '2026-12-20T00:00:00Z',
    pushed_at: '2026-12-26T12:00:00Z',
    homepage: null,
    fork: false,
    archived: false,
    ...overrides,
  }
}

/** A card with a note; the overrides are what the test is about. */
function buildCard(overrides: Record<string, unknown> = {}): object {
  return {
    id: 'card-1',
    repo_owner: 'laststance',
    repo_name: 'nsx',
    github_repo_id: 7,
    board: { id: 'board-1', name: 'Work' },
    projectinfo: {
      github_repo_id: 7,
      note: '[{"type":"p","children":[{"text":"Ask about the license"}]}]',
      links: [
        { type: 'vercel', url: 'https://nsx.vercel.app' },
        { type: 'custom', url: 'javascript:alert(1)' },
        { type: 'sentry', url: '' },
      ],
      v1_definition: 'A user can sign in.',
      v1_steps: [{ text: 'README.md exists', done: false }],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    },
    ...overrides,
  }
}

async function loadReady(): Promise<Portfolio> {
  const load = await loadPortfolio()
  if (load.status !== 'ready') throw new Error(`Not ready: ${load.status}`)
  return load.portfolio
}

async function loadFirst(): Promise<PortfolioRepository> {
  const [first] = (await loadReady()).repositories
  if (!first) throw new Error('No repository')
  return first
}

describe('loadPortfolio', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    harness.rows.clear()
    harness.filters.length = 0
    harness.databaseError = null
    harness.getGitHubToken.mockResolvedValue('fake-token')
    harness.getCatalog.mockResolvedValue({
      repositories: [buildGitHubRepository()],
    })
    harness.readOpenWorkCounts.mockResolvedValue({})
    harness.readDefaultBranches.mockResolvedValue({})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  test('a repository without a row and without a card is in Inbox, on no board', async () => {
    expect(await loadFirst()).toEqual({
      id: 7,
      owner: 'laststance',
      name: 'nsx',
      fullName: 'laststance/nsx',
      description: 'Monorepo workspace CLI tool',
      language: 'TypeScript',
      topics: ['cli'],
      visibility: 'public',
      isFork: false,
      isArchivedOnGitHub: false,
      lastPush: { at: '2026-12-26T12:00:00Z', hoursAgo: 24 },
      websiteUrl: null,
      openWork: { status: 'loading' },
      defaultBranch: { status: 'loading' },
      stage: 'Inbox',
      priority: 'Normal',
      nextAction: '',
      cards: [],
      note: '',
      links: [],
      v1Plan: null,
    })
  })

  test('stage, priority and next action belong to the repository with that GitHub id', async () => {
    // Arrange
    harness.rows.set('repository_portfolio', [
      {
        github_repo_id: 8,
        stage: 'Done',
        priority: 'Low',
        next_action: 'Another one',
      },
      {
        github_repo_id: 7,
        stage: 'Active',
        priority: 'High',
        next_action: 'Publish the guide',
      },
    ])

    // Assert
    expect(await loadFirst()).toMatchObject({
      stage: 'Active',
      priority: 'High',
      nextAction: 'Publish the guide',
    })
  })

  test('a user with more than 1,000 stored rows gets the last one too', async () => {
    // Arrange
    harness.rows.set(
      'repository_portfolio',
      Array.from({ length: 1001 }, (_, index) => ({
        github_repo_id: index === 1000 ? 7 : 10_000 + index,
        stage: 'Paused',
        priority: 'Normal',
        next_action: '',
      })),
    )

    // Assert
    expect((await loadFirst()).stage).toBe('Paused')
  })

  test('a card shows its board, note, links that open and v1 plan', async () => {
    // Arrange
    harness.rows.set('repocard', [buildCard()])

    // Assert
    expect(await loadFirst()).toMatchObject({
      cards: [{ id: 'card-1', boardId: 'board-1', boardName: 'Work' }],
      note: 'Ask about the license',
      links: [{ type: 'vercel', url: 'https://nsx.vercel.app/' }],
      v1Plan: {
        definition: 'A user can sign in.',
        steps: [{ text: 'README.md exists', done: false }],
      },
    })
  })

  test('a repository renamed on GitHub keeps its card', async () => {
    // Arrange
    harness.rows.set('repocard', [buildCard({ repo_name: 'the-old-name' })])

    // Assert
    expect((await loadFirst()).cards[0]?.id).toBe('card-1')
  })

  test('a card without a GitHub id is found by its name in any letter case', async () => {
    // Arrange
    harness.rows.set('repocard', [
      buildCard({ github_repo_id: null, repo_owner: 'LastStance' }),
    ])

    // Assert
    expect((await loadFirst()).cards[0]?.id).toBe('card-1')
  })

  test('a card of another repository that had this name before is not taken', async () => {
    // Arrange
    harness.rows.set('repocard', [buildCard({ github_repo_id: 99 })])

    // Assert
    expect(await loadFirst()).toMatchObject({ cards: [], note: '' })
  })

  test('the note of another repository that had this name before is not shown', async () => {
    // Arrange
    harness.rows.set('repocard', [
      buildCard({
        github_repo_id: null,
        projectinfo: { github_repo_id: 99, note: 'Not mine', links: [] },
      }),
    ])

    // Assert
    expect(await loadFirst()).toMatchObject({
      cards: [{ id: 'card-1' }],
      note: '',
      v1Plan: null,
    })
  })

  test('the list is there while GitHub still counts, and the counts follow', async () => {
    // Arrange
    const { promise, resolve } =
      Promise.withResolvers<Record<number, OpenWorkCounts>>()
    harness.readOpenWorkCounts.mockReturnValue(promise)

    // Act
    const portfolio = await loadReady()
    resolve({
      7: { issues: 3, pullRequests: 0, pushedAt: '2026-12-27T11:00:00Z' },
    })

    // Assert
    expect(portfolio.repositories).toHaveLength(1)
    expect(portfolio.loadedAt).toBe(NOW)
    expect(harness.readOpenWorkCounts).toHaveBeenCalledWith('fake-token', [
      'R_7',
    ])
    await expect(portfolio.openWorkById).resolves.toEqual({
      7: {
        openWork: { status: 'known', issues: 3, pullRequests: 0 },
        lastPush: { at: '2026-12-27T11:00:00Z', hoursAgo: 1 },
      },
    })
  })

  test('CI and the last human commit follow on their own, also while GitHub still counts', async () => {
    // Arrange
    harness.getCatalog.mockResolvedValue({
      repositories: [
        buildGitHubRepository(),
        buildGitHubRepository({ id: 8, node_id: 'R_8' }),
        buildGitHubRepository({ id: 9, node_id: 'R_9' }),
      ],
    })
    harness.readOpenWorkCounts.mockReturnValue(new Promise(() => undefined))
    harness.readDefaultBranches.mockResolvedValue({
      7: {
        ci: 'failing',
        lastHumanCommit: { status: 'found', at: '2026-12-25T11:30:00Z' },
      },
      8: { ci: 'passing', lastHumanCommit: { status: 'not-found' } },
      9: { ci: 'none', lastHumanCommit: { status: 'no-commits' } },
    })

    // Act
    const portfolio = await loadReady()

    // Assert
    expect(harness.readDefaultBranches).toHaveBeenCalledWith('fake-token', [
      'R_7',
      'R_8',
      'R_9',
    ])
    await expect(portfolio.defaultBranchById).resolves.toEqual({
      7: {
        defaultBranch: {
          status: 'known',
          ci: 'failing',
          lastHumanCommit: {
            status: 'found',
            at: '2026-12-25T11:30:00Z',
            hoursAgo: 48,
          },
        },
      },
      8: {
        defaultBranch: {
          status: 'known',
          ci: 'passing',
          lastHumanCommit: { status: 'not-found' },
        },
      },
      9: {
        defaultBranch: {
          status: 'known',
          ci: 'none',
          lastHumanCommit: { status: 'no-commits' },
        },
      },
    })
  })

  test('without a GitHub token the user is asked to sign in, and GitHub is not', async () => {
    // Arrange
    harness.getGitHubToken.mockResolvedValue(null)

    // Assert
    await expect(loadPortfolio()).resolves.toEqual({ status: 'sign-in-needed' })
    expect(harness.getCatalog).not.toHaveBeenCalled()
  })

  test.each([
    ['live user', buildAxiosError(401)],
    [
      'cached pages',
      Object.assign(new Error('GitHub catalog request failed'), {
        status: 401,
      }),
    ],
  ])(
    'a token GitHub refuses asks the user to sign in (%s)',
    async (_, error) => {
      // Arrange
      harness.getCatalog.mockRejectedValue(error)

      // Assert
      await expect(loadPortfolio()).resolves.toEqual({
        status: 'sign-in-needed',
      })
    },
  )

  test('a failure of GitHub ends on the error page, without the token in the error', async () => {
    // Arrange
    harness.getCatalog.mockRejectedValue(buildAxiosError(502))

    // Act
    const error = await loadPortfolio().catch((thrown: unknown) => thrown)

    // Assert
    expect(error).toEqual(
      new Error('GitHub did not answer with the repositories: 502'),
    )
    expect(error).not.toHaveProperty('cause')
    expect(JSON.stringify(error)).not.toContain('fake-token')
  })

  test('asks the database for rows of the signed-in user only', async () => {
    // Act
    await loadReady()

    // Assert
    expect(harness.filters).toEqual([
      `repocard: board.user_id = ${USER_ID}`,
      `repository_portfolio: user_id = ${USER_ID}`,
    ])
  })

  test('a failure of the database ends on the error page', async () => {
    // Arrange
    harness.databaseError = { message: 'connection refused' }

    // Assert
    await expect(loadPortfolio()).rejects.toThrow('connection refused')
  })

  test('too many visits in a minute are told so, and GitHub is not asked', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      allowed: false,
      error: 'Too many GitHub API requests. Please try again later.',
    })

    // Assert
    await expect(loadPortfolio()).resolves.toEqual({
      status: 'too-many-requests',
      message: 'Too many GitHub API requests. Please try again later.',
    })
    expect(checkRateLimit).toHaveBeenCalledWith('githubApi', USER_ID)
    expect(harness.getCatalog).not.toHaveBeenCalled()
  })
})

/** What Axios throws: its config holds the token. */
function buildAxiosError(status: number): AxiosError {
  const headers = new AxiosHeaders({ Authorization: 'Bearer fake-token' })
  return new AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    { headers },
    null,
    {
      status,
      statusText: '',
      data: null,
      headers: {},
      config: { headers },
    },
  )
}
