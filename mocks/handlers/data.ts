/**
 * Shared Mock Data for MSW Handlers
 *
 * Contains mock data, types, constants, and helper functions
 * used by both Supabase and GitHub API handlers.
 *
 * @see https://mswjs.io/docs/concepts/request-handler
 */

import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

// ============================================================================
// Configuration
// ============================================================================

/**
 * Supabase base URL from environment
 * Falls back to the local Supabase if not set
 */
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321'

export const GITHUB_API_URL = 'https://api.github.com'

// ============================================================================
// Mock Data Types
// ============================================================================

/**
 * Mock user data for authentication
 */
export interface MockUser {
  id: string
  email: string
  app_metadata: {
    provider: string
    providers: string[]
  }
  user_metadata: {
    avatar_url: string
    email: string
    full_name: string
    user_name: string
  }
  created_at: string
}

/**
 * Mock session data
 */
export interface MockSession {
  access_token: string
  refresh_token: string
  expires_in: number
  expires_at: number
  token_type: string
  user: MockUser
}

// ============================================================================
// Mock Data Constants
// ============================================================================

export const MOCK_USER_ID = 'test-user-id-12345'
export const MOCK_BOARD_ID = 'board-1'
export const MOCK_STATUS_IDS = {
  backlog: 'status-1',
  todo: 'status-2',
  inProgress: 'status-3',
  review: 'status-4',
  done: 'status-5',
}
export const MOCK_CARD_ID = 'card-1'

/**
 * Mock Supabase user
 */
export const mockUser: MockUser = {
  id: MOCK_USER_ID,
  email: 'test@gitbox.dev',
  app_metadata: {
    provider: 'github',
    providers: ['github'],
  },
  user_metadata: {
    avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    email: 'test@gitbox.dev',
    full_name: 'Test User',
    user_name: 'testuser',
  },
  created_at: '2024-01-01T00:00:00.000Z',
}

/**
 * Mock Supabase session
 */
export const mockSession: MockSession = {
  access_token: 'mock-access-token-xyz',
  refresh_token: 'mock-refresh-token-xyz',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: 'bearer',
  user: mockUser,
}

/**
 * Initial mock boards data (immutable reference for reset)
 */
const INITIAL_MOCK_BOARDS = [
  {
    id: MOCK_BOARD_ID,
    name: 'Test Board',
    subtitle: null as string | null,
    user_id: MOCK_USER_ID,
    theme: 'sunrise',
    settings: null,
    is_favorite: false,
    position: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'board-2',
    name: 'Work Projects',
    subtitle: null as string | null,
    user_id: MOCK_USER_ID,
    theme: 'midnight',
    settings: null,
    is_favorite: false,
    position: 0,
    created_at: '2024-01-02T00:00:00.000Z',
    updated_at: '2024-01-02T00:00:00.000Z',
  },
]

export type MockBoard = (typeof INITIAL_MOCK_BOARDS)[number]

/**
 * Mock boards data (mutable to allow state persistence in tests)
 * Reset via POST /__msw__/reset endpoint between tests
 */
export const mockBoards: MockBoard[] = INITIAL_MOCK_BOARDS.map((b) => ({
  ...b,
}))

/**
 * Update a board in the mock data array
 *
 * @param boardId - Board ID to update
 * @param updates - Partial board data to merge
 * @returns Updated board or null if not found
 */
export function updateMockBoard(
  boardId: string,
  updates: Partial<MockBoard>,
): MockBoard | null {
  const index = mockBoards.findIndex((b) => b.id === boardId)
  if (index === -1) return null

  const existingBoard = mockBoards[index]
  if (!existingBoard) return null
  const updatedBoard = {
    ...existingBoard,
    ...updates,
    updated_at: new Date().toISOString(),
  }
  mockBoards[index] = updatedBoard
  return updatedBoard
}

/**
 * Mock status lists (Kanban columns)
 */
export const mockStatusLists = [
  {
    id: MOCK_STATUS_IDS.backlog,
    name: 'Pending',
    board_id: MOCK_BOARD_ID,
    color: '#8B7355',
    order: 0,
    grid_row: 0,
    grid_col: 0,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: MOCK_STATUS_IDS.todo,
    name: 'Planning',
    board_id: MOCK_BOARD_ID,
    color: '#6B8E23',
    order: 1,
    grid_row: 0,
    grid_col: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: MOCK_STATUS_IDS.inProgress,
    name: 'Focus Development',
    board_id: MOCK_BOARD_ID,
    color: '#CD853F',
    order: 2,
    grid_row: 0,
    grid_col: 2,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: MOCK_STATUS_IDS.review,
    name: 'MVP Release',
    board_id: MOCK_BOARD_ID,
    color: '#4682B4',
    order: 3,
    grid_row: 0,
    grid_col: 3,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: MOCK_STATUS_IDS.done,
    name: 'Production Release',
    board_id: MOCK_BOARD_ID,
    color: '#556B2F',
    order: 4,
    grid_row: 0,
    grid_col: 4,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
]

/**
 * Mock repo cards
 */
export const mockRepoCards = [
  {
    id: MOCK_CARD_ID,
    board_id: MOCK_BOARD_ID,
    status_id: MOCK_STATUS_IDS.todo,
    repo_owner: 'testuser',
    repo_name: 'test-repo',
    order: 0,
    meta: {
      stars: 42,
      language: 'TypeScript',
      topics: ['react', 'nextjs'],
      visibility: 'public',
      description: 'A test repository for GitBox',
      updatedAt: '2024-01-15T00:00:00.000Z',
    },
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'card-2',
    board_id: MOCK_BOARD_ID,
    status_id: MOCK_STATUS_IDS.inProgress,
    repo_owner: 'testuser',
    repo_name: 'another-repo',
    order: 0,
    meta: {
      stars: 128,
      language: 'JavaScript',
      topics: ['nodejs', 'api'],
      visibility: 'public',
      description: 'Another test repository',
      updatedAt: '2024-01-10T00:00:00.000Z',
    },
    created_at: '2024-01-02T00:00:00.000Z',
    updated_at: '2024-01-05T00:00:00.000Z',
  },
  {
    id: 'card-3',
    board_id: MOCK_BOARD_ID,
    status_id: MOCK_STATUS_IDS.backlog,
    repo_owner: 'laststance',
    repo_name: 'create-react-app-vite',
    order: 0,
    meta: {
      stars: 500,
      language: 'TypeScript',
      topics: ['vite', 'react', 'template'],
      visibility: 'public',
      description: 'Create React App + Vite template',
      updatedAt: '2024-01-20T00:00:00.000Z',
    },
    created_at: '2024-01-03T00:00:00.000Z',
    updated_at: '2024-01-03T00:00:00.000Z',
  },
  // Additional cards in To Do column for intra-column reorder E2E testing
  {
    id: 'card-4',
    board_id: MOCK_BOARD_ID,
    status_id: MOCK_STATUS_IDS.todo,
    repo_owner: 'laststance',
    repo_name: 'nsx',
    order: 1,
    meta: {
      stars: 85,
      language: 'TypeScript',
      topics: ['cli', 'monorepo', 'npm'],
      visibility: 'public',
      description: 'Monorepo workspace CLI tool',
      updatedAt: '2024-01-18T00:00:00.000Z',
    },
    created_at: '2024-01-04T00:00:00.000Z',
    updated_at: '2024-01-04T00:00:00.000Z',
  },
  {
    id: 'card-5',
    board_id: MOCK_BOARD_ID,
    status_id: MOCK_STATUS_IDS.todo,
    repo_owner: 'laststance',
    repo_name: 'use-app-state',
    order: 2,
    meta: {
      stars: 120,
      language: 'TypeScript',
      topics: ['react', 'hooks', 'state'],
      visibility: 'public',
      description: 'Simple React state management hook',
      updatedAt: '2024-01-12T00:00:00.000Z',
    },
    created_at: '2024-01-05T00:00:00.000Z',
    updated_at: '2024-01-05T00:00:00.000Z',
  },
]

/**
 * Mock GitHub user
 */
export const mockGitHubUser = {
  id: 12345,
  login: 'testuser',
  avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
  name: 'Test User',
  type: 'User' as const,
  html_url: 'https://github.com/testuser',
  email: 'test@gitbox.dev',
}

/**
 * A moment before the mock server started. How long ago a repository was
 * pushed to is shown, so a fixed date would change the page every day.
 *
 * @param hours - How long before.
 * @returns ISO 8601, as GitHub returns it.
 */
function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
}

/**
 * Mock GitHub repositories
 */
export const mockGitHubRepos = [
  {
    id: 1,
    node_id: 'R_kgDOGq0qMQ',
    name: 'test-repo',
    full_name: 'testuser/test-repo',
    owner: {
      login: 'testuser',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    },
    description: 'A test repository for GitBox',
    html_url: 'https://github.com/testuser/test-repo',
    homepage: 'https://test-repo.dev',
    stargazers_count: 42,
    watchers_count: 42,
    language: 'TypeScript',
    topics: ['react', 'nextjs'],
    visibility: 'public' as const,
    updated_at: '2024-01-15T00:00:00.000Z',
    created_at: '2023-01-01T00:00:00.000Z',
    pushed_at: hoursAgo(2 * 24),
    fork: false,
    archived: false,
  },
  {
    id: 2,
    node_id: 'R_kgDOGq0qMg',
    name: 'another-repo',
    full_name: 'testuser/another-repo',
    owner: {
      login: 'testuser',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    },
    description: 'Another test repository',
    html_url: 'https://github.com/testuser/another-repo',
    homepage: null,
    stargazers_count: 128,
    watchers_count: 128,
    language: 'JavaScript',
    topics: ['nodejs', 'api'],
    visibility: 'public' as const,
    updated_at: '2024-01-10T00:00:00.000Z',
    created_at: '2023-06-01T00:00:00.000Z',
    pushed_at: hoursAgo(120 * 24),
    fork: true,
    archived: false,
  },
  {
    id: 3,
    node_id: 'R_kgDOGq0qMz',
    name: 'private-project',
    full_name: 'testuser/private-project',
    owner: {
      login: 'testuser',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    },
    description: 'A private project',
    html_url: 'https://github.com/testuser/private-project',
    homepage: null,
    stargazers_count: 0,
    watchers_count: 1,
    language: 'Python',
    topics: ['private', 'internal'],
    visibility: 'private' as const,
    updated_at: '2024-01-20T00:00:00.000Z',
    created_at: '2024-01-01T00:00:00.000Z',
    pushed_at: hoursAgo(10 * 24),
    fork: false,
    archived: false,
  },
  {
    id: 4,
    node_id: 'R_kgDOGq0qNA',
    name: 'create-react-app-vite',
    full_name: 'laststance/create-react-app-vite',
    owner: {
      login: 'laststance',
      avatar_url: 'https://avatars.githubusercontent.com/u/100?v=4',
    },
    description: 'Create React App + Vite template',
    html_url: 'https://github.com/laststance/create-react-app-vite',
    homepage: 'https://github.com/laststance/create-react-app-vite',
    stargazers_count: 500,
    watchers_count: 500,
    language: 'TypeScript',
    topics: ['vite', 'react', 'template'],
    visibility: 'public' as const,
    updated_at: '2024-01-20T00:00:00.000Z',
    created_at: '2023-03-01T00:00:00.000Z',
    pushed_at: hoursAgo(400 * 24),
    fork: false,
    archived: true,
  },
  {
    id: 5,
    node_id: 'R_kgDOGq0qNB',
    name: 'nsx',
    full_name: 'laststance/nsx',
    owner: {
      login: 'laststance',
      avatar_url: 'https://avatars.githubusercontent.com/u/100?v=4',
    },
    description: 'Monorepo workspace CLI tool',
    html_url: 'https://github.com/laststance/nsx',
    homepage: 'https://www.npmjs.com/package/nsx',
    stargazers_count: 85,
    watchers_count: 85,
    language: 'TypeScript',
    topics: ['cli', 'monorepo', 'npm'],
    visibility: 'public' as const,
    updated_at: '2024-01-18T00:00:00.000Z',
    created_at: '2023-05-01T00:00:00.000Z',
    pushed_at: hoursAgo(5),
    fork: false,
    archived: false,
  },
]

/**
 * Open issues and pull requests by `node_id`, as GraphQL counts them. A
 * repository that is not listed has none.
 */
export const mockOpenWork: Record<
  string,
  { issues: number; pullRequests: number }
> = {
  R_kgDOGq0qMQ: { issues: 3, pullRequests: 1 },
  R_kgDOGq0qNA: { issues: 12, pullRequests: 0 },
  R_kgDOGq0qNB: { issues: 0, pullRequests: 2 },
}

/** Author of a commit as GraphQL names it: the owner, or an app. */
const mockHuman = {
  name: 'Test User',
  email: 'test@gitbox.dev',
  user: { login: 'testuser' },
}
const mockBot = {
  name: 'dependabot[bot]',
  email: '49699333+dependabot[bot]@users.noreply.github.com',
  user: { login: 'dependabot[bot]' },
}

/** The default branch of a repository: its checks, and who committed when. */
interface MockDefaultBranch {
  statusCheckRollup: { state: string } | null
  commits: { committedDate: string; author: typeof mockHuman }[]
}

/**
 * The default branch of a repository without CI, whose last push was a commit
 * of its owner: every repository, unless a scenario says otherwise.
 *
 * @param pushedAt - The last push.
 * @returns One commit, and no checks.
 */
export const toQuietDefaultBranch = (pushedAt: string): MockDefaultBranch => ({
  statusCheckRollup: null,
  commits: [{ committedDate: pushedAt, author: mockHuman }],
})

/**
 * Default branches by `node_id` in the scenario `ci-failing`. The names are in
 * `e2e/helpers/github-scenario.ts`.
 */
export const mockFailingDefaultBranches: Record<string, MockDefaultBranch> = {
  // testuser/private-project: three updates of a bot since the owner left
  R_kgDOGq0qMz: {
    statusCheckRollup: { state: 'FAILURE' },
    commits: [
      { committedDate: hoursAgo(10 * 24), author: mockBot },
      { committedDate: hoursAgo(40 * 24), author: mockBot },
      { committedDate: hoursAgo(70 * 24), author: mockBot },
      { committedDate: hoursAgo(240 * 24), author: mockHuman },
    ],
  },
  // laststance/nsx: bots alone, and CI passes
  R_kgDOGq0qNB: {
    statusCheckRollup: { state: 'SUCCESS' },
    commits: Array.from({ length: 10 }, (_, index) => ({
      committedDate: hoursAgo(5 + index * 24),
      author: mockBot,
    })),
  },
  // octocat/hello-world: bots alone, and CI fails
  R_kgDOGq0qNC: {
    statusCheckRollup: { state: 'ERROR' },
    commits: Array.from({ length: 10 }, (_, index) => ({
      committedDate: hoursAgo((30 + index) * 24),
      author: mockBot,
    })),
  },
}

/** What GitHub says about one repository to the queries of the page `/vigil`. */
interface MockVigilAnswer {
  statusCheckRollup: object | null
  runs: {
    name: string
    event: string
    conclusion: string
    createdAt: string
  }[]
  commits: { committedDate: string; author: typeof mockHuman }[]
  /** Open issues of a visitor, answered or not. */
  issues: { id: string; createdAt: string; isAnswered: boolean }[]
  outsidePullRequestCount: number
}

/** The checks of a last commit: how many there are, and which of them failed. */
const toMockRollup = (checkCount: number, failed: string[] = []): object => ({
  state: failed.length > 0 ? 'FAILURE' : 'SUCCESS',
  contexts: {
    totalCount: checkCount,
    nodes: failed.map((name) => ({
      __typename: 'CheckRun',
      name,
      conclusion: 'FAILURE',
      status: 'COMPLETED',
      startedAt: hoursAgo(24),
    })),
  },
})

/**
 * A repository nobody waits in, whose last push was a commit of its owner. Like
 * {@link toQuietDefaultBranch} it has no CI: every repository, unless the
 * scenario `vigil-lanes` says otherwise.
 *
 * @param pushedAt - The last push.
 * @returns The answers to the four queries of `src/lib/github/vigil-facts.ts`.
 */
export const toMockVigilAnswer = (pushedAt: string): MockVigilAnswer => ({
  statusCheckRollup: null,
  runs: [],
  commits: [{ committedDate: pushedAt, author: mockHuman }],
  issues: [],
  outsidePullRequestCount: 0,
})

/**
 * The repositories of the scenario `vigil-lanes`: one for each lane of the page
 * `/vigil`, and two that are quiet. Beside them the account has those of
 * {@link mockGitHubRepos}, which have no CI.
 */
const MOCK_VIGIL: {
  name: string
  pushedDaysAgo: number
  answer: Partial<MockVigilAnswer>
}[] = [
  {
    // Build red, and only a bot has worked on it
    name: 'red-build',
    pushedDaysAgo: 4,
    answer: {
      statusCheckRollup: toMockRollup(4, ['lint']),
      commits: [{ committedDate: hoursAgo(4 * 24), author: mockBot }],
    },
  },
  {
    // Its checks pass. A run on a schedule failed, and "Build" passed again
    name: 'red-schedule',
    pushedDaysAgo: 5,
    answer: {
      statusCheckRollup: toMockRollup(2),
      runs: [
        {
          name: 'Build',
          event: 'push',
          conclusion: 'FAILURE',
          createdAt: hoursAgo(5 * 24),
        },
        {
          name: 'Build',
          event: 'push',
          conclusion: 'SUCCESS',
          createdAt: hoursAgo(4 * 24),
        },
        {
          name: 'E2E',
          event: 'schedule',
          conclusion: 'FAILURE',
          createdAt: hoursAgo(1 * 24),
        },
      ],
    },
  },
  {
    // A visitor waits in one of two issues
    name: 'visited',
    pushedDaysAgo: 30,
    answer: {
      statusCheckRollup: toMockRollup(2),
      issues: [
        { id: 'I_answered', createdAt: hoursAgo(900 * 24), isAnswered: true },
        { id: 'I_waiting', createdAt: hoursAgo(857 * 24), isAnswered: false },
      ],
    },
  },
  {
    name: 'broken-updates',
    pushedDaysAgo: 40,
    answer: {
      statusCheckRollup: toMockRollup(2),
      runs: [
        {
          name: 'Dependabot Updates',
          event: 'dynamic',
          conclusion: 'FAILURE',
          createdAt: hoursAgo(14 * 24),
        },
      ],
    },
  },
  {
    name: 'bots-only',
    pushedDaysAgo: 4,
    answer: {
      statusCheckRollup: toMockRollup(2),
      commits: [
        { committedDate: hoursAgo(4 * 24), author: mockBot },
        { committedDate: hoursAgo(61 * 24), author: mockHuman },
      ],
    },
  },
  {
    name: 'calm',
    pushedDaysAgo: 3,
    answer: { statusCheckRollup: toMockRollup(2) },
  },
  // Without CI too, but nobody has pushed to it in 90 days
  { name: 'asleep', pushedDaysAgo: 120, answer: {} },
]

/** What GitHub lists in the scenario `vigil-lanes`: `testuser/red-build` and the others. */
export const mockVigilRepos = MOCK_VIGIL.map(
  ({ name, pushedDaysAgo }, index) => ({
    id: 3001 + index,
    node_id: `R_vigil_${name}`,
    name,
    full_name: `testuser/${name}`,
    owner: {
      login: 'testuser',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    },
    description: null,
    html_url: `https://github.com/testuser/${name}`,
    homepage: null,
    stargazers_count: 0,
    watchers_count: 0,
    language: 'Go',
    topics: [],
    visibility: 'public' as const,
    updated_at: '2024-01-01T00:00:00.000Z',
    created_at: '2023-01-01T00:00:00.000Z',
    pushed_at: hoursAgo(pushedDaysAgo * 24),
    fork: false,
    archived: false,
  }),
)

/** The answers about {@link mockVigilRepos} by `node_id`. */
export const mockVigilAnswers: Record<
  string,
  Partial<MockVigilAnswer>
> = Object.fromEntries(
  MOCK_VIGIL.map(({ name, answer }) => [`R_vigil_${name}`, answer]),
)

/** Whether a maintainer has commented, by the id of a visitor's issue. */
export const mockAnsweredIssueIds: ReadonlySet<string> = new Set(
  MOCK_VIGIL.flatMap(({ answer }) =>
    (answer.issues ?? [])
      .filter(({ isAnswered }) => isAnswered)
      .map(({ id }) => id),
  ),
)

/**
 * Repositories an account with more than one page of rows has besides
 * {@link mockGitHubRepos}: `testuser/sample-01` to `testuser/sample-55`.
 */
export const mockManyGitHubRepos = Array.from({ length: 55 }, (_, index) => {
  const name = `sample-${String(index + 1).padStart(2, '0')}`
  return {
    id: 1001 + index,
    node_id: `R_sample_${index + 1}`,
    name,
    full_name: `testuser/${name}`,
    owner: {
      login: 'testuser',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345?v=4',
    },
    description: null,
    html_url: `https://github.com/testuser/${name}`,
    homepage: null,
    stargazers_count: 0,
    watchers_count: 0,
    language: 'Go',
    topics: [],
    visibility: 'public' as const,
    updated_at: '2024-01-01T00:00:00.000Z',
    created_at: '2023-01-01T00:00:00.000Z',
    pushed_at: hoursAgo((20 + index) * 24),
    fork: false,
    archived: false,
  }
})

/** A repository with a name of 100 letters in one word, the longest GitHub allows. */
export const mockRepositoryWithLongName = {
  ...mockManyGitHubRepos[0]!,
  id: 2001,
  node_id: 'R_long_name',
  name: 'W'.repeat(100),
  full_name: `testuser/${'W'.repeat(100)}`,
}

/**
 * A public repository of somebody else: GitHub knows it by name and by id, and
 * the picker does not list it, because it is in no account or organization of the
 * mock user. It sits on no board of the seed. An AI agent may add it.
 */
export const mockPublicRepoOfAnotherUser = {
  id: 6,
  node_id: 'R_kgDOGq0qNC',
  name: 'hello-world',
  full_name: 'octocat/hello-world',
  owner: {
    login: 'octocat',
    avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4',
  },
  description: 'My first repository on GitHub!',
  html_url: 'https://github.com/octocat/hello-world',
  homepage: null,
  stargazers_count: 2500,
  watchers_count: 2500,
  language: null,
  topics: [],
  visibility: 'public' as const,
  updated_at: '2024-01-12T00:00:00.000Z',
  created_at: '2022-01-26T00:00:00.000Z',
  pushed_at: hoursAgo(30 * 24),
  fork: false,
  archived: false,
}

/**
 * Names a repository had before, and the name it has now. GitHub answers a
 * request for the old one with the repository as it is today.
 */
export const mockRenamedRepositories: Record<string, string> = {
  'octocat/hello-old-world': 'octocat/hello-world',
}

/**
 * Mock GitHub organizations
 */
export const mockGitHubOrgs = [
  {
    id: 100,
    login: 'laststance',
    avatar_url: 'https://avatars.githubusercontent.com/u/100?v=4',
    description: 'Laststance.io organization',
  },
  {
    id: 101,
    login: 'test-org',
    avatar_url: 'https://avatars.githubusercontent.com/u/101?v=4',
    description: 'Test organization for development',
  },
]

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Parse URL search params from request
 *
 * @param request - The incoming HTTP request
 * @returns Parsed URLSearchParams object
 */
export function getSearchParams(request: Request): URLSearchParams {
  const url = new URL(request.url)
  return url.searchParams
}

/**
 * Filter mock data based on query parameters
 *
 * @param data - Array of mock data items
 * @param params - URL search parameters
 * @returns Filtered data array
 */
export function filterByParams<T extends Record<string, unknown>>(
  data: T[],
  params: URLSearchParams,
): T[] {
  let filtered = [...data]

  // Handle Supabase PostgREST query parameters
  for (const [key, value] of params.entries()) {
    // Handle eq filter (e.g., board_id=eq.board-1, is_favorite=eq.true)
    if (value.startsWith('eq.')) {
      const filterValue = value.slice(3)
      filtered = filtered.filter((item) => {
        const itemValue = item[key]
        // Handle boolean comparisons (PostgREST sends "true"/"false" as strings)
        if (typeof itemValue === 'boolean') {
          return itemValue === (filterValue === 'true')
        }
        return itemValue === filterValue
      })
    }
  }

  return filtered
}

// ============================================================================
// Exported Mock Data (for use in tests/stories)
// ============================================================================

/**
 * Mock project info (comments, notes, links), one row per user and
 * repository (issue #216). The comments match the cards of the same
 * repository in the mock board. `repo_key` is built by
 * {@link toRepoIdentifier}, the string the database generates.
 */
export const mockProjectInfo = [
  {
    id: 'projinfo-1',
    user_id: MOCK_USER_ID,
    repo_owner: 'testuser',
    repo_name: 'test-repo',
    note: 'Important project notes here',
    comment: 'npmリリース完了、当分は機能追加予定なし',
    links: [
      { title: 'Documentation', url: 'https://docs.example.com' },
      { title: 'Staging', url: 'https://staging.example.com' },
    ],
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'projinfo-2',
    user_id: MOCK_USER_ID,
    repo_owner: 'testuser',
    repo_name: 'another-repo',
    note: 'Another repo notes',
    comment: 'プロトタイプ作ったけど微妙、差分表示エディタで苦戦中',
    links: [],
    created_at: '2024-01-02T00:00:00.000Z',
    updated_at: '2024-01-02T00:00:00.000Z',
  },
  {
    id: 'projinfo-3',
    user_id: MOCK_USER_ID,
    repo_owner: 'laststance',
    repo_name: 'create-react-app-vite',
    note: '',
    comment: '', // Empty comment for testing empty state
    links: [],
    created_at: '2024-01-03T00:00:00.000Z',
    updated_at: '2024-01-03T00:00:00.000Z',
  },
  {
    id: 'projinfo-4',
    user_id: MOCK_USER_ID,
    repo_owner: 'laststance',
    repo_name: 'nsx',
    note: 'CLI tool documentation',
    comment: 'v2.0リリース準備中',
    links: [{ title: 'npm', url: 'https://www.npmjs.com/package/nsx' }],
    created_at: '2024-01-04T00:00:00.000Z',
    updated_at: '2024-01-04T00:00:00.000Z',
  },
  // card-5 has no projectinfo - testing when projectinfo doesn't exist
].map((row) => ({
  ...row,
  repo_key: toRepoIdentifier(row.repo_owner, row.repo_name),
}))

/**
 * Initial mock user settings (immutable reference for reset)
 */
const INITIAL_MOCK_USER_SETTINGS = {
  user_id: MOCK_USER_ID,
  boards_page_title: null as string | null,
  boards_page_subtitle: null as string | null,
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2024-01-01T00:00:00.000Z',
}

/**
 * Mock user settings (boards page customization)
 * NULL values = use defaults ("My Boards", default subtitle)
 * Reset via resetMockData() between tests for isolation
 */
export const mockUserSettings = { ...INITIAL_MOCK_USER_SETTINGS }
