import type { BoardSummary } from '@/components/Boards/summarize-boards'
import { isOnFocusBoard } from '@/lib/portfolio/focus-board'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import type {
  Ci,
  PortfolioRepository,
  Priority,
  Stage,
} from '@/lib/portfolio/model'
import type {
  CheckFacts,
  OutsideWorkFacts,
  VigilFacts,
  VigilFactsById,
  WeekState,
} from '@/lib/portfolio/vigil'
import type { Tables } from '@/lib/supabase/types'

/** Whose repositories they are: an owner nobody takes for a real account. */
const OWNER = 'your-name'

/** Below zero, so none is the id of a repository on GitHub. */
export const MOCK_REPOSITORY_IDS = {
  recipeApp: -1,
  habitTracker: -2,
  oldBlog: -3,
  weatherWidget: -4,
  photoSorter: -5,
  markdownNotes: -6,
  budgetTracker: -7,
  portfolioSite: -8,
} as const

export const MOCK_BOARD_IDS = {
  sideProjects: 'onboarding-side-projects',
  learning: 'onboarding-learning',
  finished: 'onboarding-finished',
} as const

const BOARD_NAMES: Record<keyof typeof MOCK_BOARD_IDS, string> = {
  sideProjects: 'Side projects',
  learning: 'Learning',
  finished: 'Finished',
}

/** What tells one mock repository from another. Ages are counted from now. */
interface MockRepository {
  id: number
  name: string
  description: string
  language: string
  stage: Stage
  priority?: Priority
  nextAction?: string
  board: keyof typeof MOCK_BOARD_IDS | null
  /** Full days since the last push. */
  pushedDaysAgo: number
  /** Full days since the last commit of a person. */
  workedDaysAgo: number
  /** The last 13 weeks, the oldest first: `#` real work, `+` bots only, `.` none. */
  weeks: string
  ci?: Ci
  issues?: number
  pullRequests?: number
  checks?: Partial<CheckFacts>
  openWork?: Partial<OutsideWorkFacts>
}

const MOCK_REPOSITORIES: readonly MockRepository[] = [
  {
    id: MOCK_REPOSITORY_IDS.recipeApp,
    name: 'recipe-app',
    description: 'Cook what is in the fridge',
    language: 'TypeScript',
    stage: 'Active',
    priority: 'High',
    nextAction: 'Write the text of the start page',
    board: 'sideProjects',
    pushedDaysAgo: 0,
    workedDaysAgo: 0,
    weeks: '..#..##.#####',
  },
  {
    id: MOCK_REPOSITORY_IDS.habitTracker,
    name: 'habit-tracker',
    description: 'One tap for each good day',
    language: 'Swift',
    stage: 'Waiting',
    nextAction: 'Wait for the review of the App Store',
    board: 'learning',
    pushedDaysAgo: 6,
    workedDaysAgo: 6,
    weeks: '###.##.###.##',
  },
  {
    id: MOCK_REPOSITORY_IDS.oldBlog,
    name: 'old-blog',
    description: 'Posts from 2019 to 2023',
    language: 'Ruby',
    stage: 'Done',
    board: 'finished',
    pushedDaysAgo: 200,
    workedDaysAgo: 200,
    weeks: '.............',
    // Quiet all the same, because of its stage
    ci: 'failing',
    checks: { checkCount: 1, failingChecks: ['build'] },
  },
  {
    id: MOCK_REPOSITORY_IDS.weatherWidget,
    name: 'weather-widget',
    description: 'The weather of today in one line',
    language: 'TypeScript',
    stage: 'Inbox',
    board: 'sideProjects',
    // Pushed by a bot, 45 days after the last real commit
    pushedDaysAgo: 2,
    workedDaysAgo: 45,
    weeks: '##.##.#++++++',
    ci: 'failing',
    pullRequests: 1,
    checks: { checkCount: 4, failingChecks: ['test'] },
  },
  {
    id: MOCK_REPOSITORY_IDS.photoSorter,
    name: 'photo-sorter',
    description: 'Puts photos into folders by date',
    language: 'Python',
    stage: 'Inbox',
    board: 'sideProjects',
    pushedDaysAgo: 9,
    workedDaysAgo: 9,
    weeks: '.#..#...#..#.',
    issues: 1,
    openWork: {
      unansweredIssueCount: 1,
      oldestUnanswered: { author: 'a-visitor', daysAgo: 12 },
    },
  },
  {
    id: MOCK_REPOSITORY_IDS.markdownNotes,
    name: 'markdown-notes',
    description: 'Notes in plain files',
    language: 'Go',
    stage: 'Inbox',
    board: null,
    pushedDaysAgo: 30,
    workedDaysAgo: 30,
    weeks: '#...##..#....',
    checks: {
      failingAutomation: [{ name: 'Dependabot Updates', daysAgo: 14 }],
    },
  },
  {
    id: MOCK_REPOSITORY_IDS.budgetTracker,
    name: 'budget-tracker',
    description: 'Where the money goes, by month',
    language: 'Kotlin',
    stage: 'Inbox',
    board: null,
    pushedDaysAgo: 40,
    workedDaysAgo: 40,
    weeks: '.##..#.#.....',
    ci: 'none',
    checks: { checkCount: 0 },
  },
  {
    id: MOCK_REPOSITORY_IDS.portfolioSite,
    name: 'portfolio-site',
    description: 'What I have made so far',
    language: 'Astro',
    stage: 'Inbox',
    board: null,
    pushedDaysAgo: 4,
    workedDaysAgo: 60,
    weeks: '#.##+++++++++',
  },
]

/** What only `recipe-app` has: a note, links and an approved v1 plan. */
function describeRecipeApp(
  now: number,
): Pick<PortfolioRepository, 'note' | 'links' | 'v1Plan'> {
  return {
    note: 'The photos are too large on a phone. Try AVIF before the launch.',
    links: [
      { type: 'vercel', url: 'https://vercel.com/your-name/recipe-app' },
      {
        type: 'supabase',
        url: 'https://supabase.com/dashboard/project/recipe-app',
      },
      {
        type: 'sentry',
        url: 'https://your-name.sentry.io/projects/recipe-app',
      },
    ],
    v1Plan: {
      definition: 'Somebody can find a recipe for what is in the fridge.',
      steps: [
        { text: 'A search by ingredient finds recipes', done: true },
        { text: 'The start page says what the app does', done: false },
        { text: 'The site answers on its own domain', done: false },
      ],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: new Date(now - 7 * DAY_MS).toISOString(),
      doneAt: null,
    },
  }
}

const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_STATES: Record<string, WeekState> = { '#': 'active', '+': 'bot' }

/** Everything the five mock pages show. */
export interface MockData {
  /** All eight repositories, for Repository Inbox and Vigil. */
  portfolio: Portfolio
  /** Those that Focus Board and Project Cockpit are sent. */
  portfolioOnBoards: { focus: Portfolio; cockpit: Portfolio }
  /** Settled, as the page expects a promise. */
  factsById: Promise<VigilFactsById>
  boards: Tables<'board'>[]
  boardSummaries: Record<string, BoardSummary>
}

/**
 * Builds the mock data of an onboarding: one set of eight repositories for all
 * pages, so the same name shows what each page adds.
 *
 * Called by {@link OnboardingRun} once for each run, because `Again` starts with
 * the data as it was. Nothing of it is sent anywhere.
 *
 * @param now - The time the ages are counted from, in ms. Another one for each
 *   run: {@link useRefreshWhenOutdated} takes a time it knows for old data.
 * @returns See {@link MockData}.
 * @example
 * buildMockData(Date.now()).portfolio.repositories.length // => 8
 */
export function buildMockData(now: number): MockData {
  const at = (daysAgo: number): { at: string; hoursAgo: number } => ({
    // An hour more: "2d ago" is two full days
    at: new Date(now - daysAgo * DAY_MS - DAY_MS / 24).toISOString(),
    hoursAgo: daysAgo * 24 + 1,
  })

  const repositories = MOCK_REPOSITORIES.map((mock): PortfolioRepository => ({
    id: mock.id,
    owner: OWNER,
    name: mock.name,
    fullName: `${OWNER}/${mock.name}`,
    description: mock.description,
    language: mock.language,
    topics: [],
    visibility: 'public',
    isFork: false,
    isArchivedOnGitHub: false,
    stage: mock.stage,
    priority: mock.priority ?? 'Normal',
    nextAction: mock.nextAction ?? '',
    lastPush: at(mock.pushedDaysAgo),
    websiteUrl: null,
    openWork: {
      status: 'known',
      issues: mock.issues ?? 0,
      pullRequests: mock.pullRequests ?? 0,
    },
    defaultBranch: {
      status: 'known',
      ci: mock.ci ?? 'passing',
      lastHumanCommit: { status: 'found', ...at(mock.workedDaysAgo) },
    },
    cards: mock.board
      ? [
          {
            id: `onboarding-card-${mock.name}`,
            boardId: MOCK_BOARD_IDS[mock.board],
            boardName: BOARD_NAMES[mock.board],
            owner: OWNER,
            name: mock.name,
          },
        ]
      : [],
    ...(mock.id === MOCK_REPOSITORY_IDS.recipeApp
      ? describeRecipeApp(now)
      : { note: '', links: [], v1Plan: null }),
  }))

  const toPortfolio = (shown: PortfolioRepository[]): Portfolio => ({
    repositories: shown,
    // What a page waits for on GitHub is there at once
    openWorkById: Promise.resolve(
      Object.fromEntries(
        shown.flatMap(({ id, openWork, lastPush }) =>
          openWork.status === 'known' ? [[id, { openWork, lastPush }]] : [],
        ),
      ),
    ),
    defaultBranchById: Promise.resolve(
      Object.fromEntries(
        shown.flatMap(({ id, defaultBranch }) =>
          defaultBranch.status === 'known' ? [[id, { defaultBranch }]] : [],
        ),
      ),
    ),
    loadedAt: now,
  })

  return {
    portfolio: toPortfolio(repositories),
    portfolioOnBoards: {
      focus: toPortfolio(repositories.filter(isOnFocusBoard)),
      cockpit: toPortfolio(
        repositories.filter(({ cards }) => cards.length > 0),
      ),
    },
    factsById: Promise.resolve(
      Object.fromEntries(
        MOCK_REPOSITORIES.map((mock) => [mock.id, toVigilFacts(mock, at)]),
      ),
    ),
    boards: Object.entries(MOCK_BOARD_IDS).map(([key, id], position) => ({
      id,
      user_id: 'onboarding',
      name: BOARD_NAMES[key as keyof typeof MOCK_BOARD_IDS],
      subtitle: null,
      settings: {},
      is_favorite: false,
      position,
      created_at: at(60).at,
      updated_at: at(1).at,
    })),
    boardSummaries: {
      [MOCK_BOARD_IDS.sideProjects]: {
        cardCount: 3,
        columns: [
          { id: 'ideas', name: 'Ideas', color: '#2563EB', cardCount: 2 },
          { id: 'building', name: 'Building', color: '#16A34A', cardCount: 1 },
        ],
        updatedAt: at(0).at,
      },
      [MOCK_BOARD_IDS.learning]: {
        cardCount: 1,
        columns: [],
        updatedAt: at(6).at,
      },
      [MOCK_BOARD_IDS.finished]: {
        cardCount: 1,
        columns: [],
        updatedAt: at(40).at,
      },
    },
  }
}

/** What GitHub would say about a mock repository on Vigil. */
function toVigilFacts(
  mock: MockRepository,
  at: (daysAgo: number) => { at: string },
): VigilFacts {
  return {
    checks: {
      status: 'known',
      ci: mock.ci ?? 'passing',
      checkCount: 3,
      failingChecks: [],
      failingWorkflows: [],
      failingAutomation: [],
      pendingCheck: null,
      ...mock.checks,
    },
    openWork: {
      status: 'known',
      unansweredIssueCount: 0,
      oldestUnanswered: null,
      outsidePullRequestCount: 0,
      ...mock.openWork,
    },
    commits: {
      status: 'known',
      pushedDaysAgo: mock.pushedDaysAgo,
      lastRealCommit: {
        ...at(mock.workedDaysAgo),
        daysAgo: mock.workedDaysAgo,
      },
      weeks: Array.from(mock.weeks, (mark) => WEEK_STATES[mark] ?? 'none'),
      hasUnreadCommits: false,
    },
  }
}
