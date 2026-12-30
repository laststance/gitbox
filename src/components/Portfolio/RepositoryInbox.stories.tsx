/**
 * Repository Inbox Stories
 *
 * The page with made-up repositories: every health, a repository with a card,
 * one that nobody can break into two words, and the states in which counts
 * are missing. A save needs a session, so a stage goes back here.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import type {
  DefaultBranchById,
  OpenWorkById,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'

import { RepositoryInbox } from './RepositoryInbox'

const LOADED_AT = Date.parse('2026-12-27T12:00:00Z')

const createRepository = (
  overrides: Partial<PortfolioRepository> & { id: number; name: string },
  daysSincePush: number,
): PortfolioRepository => ({
  owner: 'octocat',
  fullName: `${overrides.owner ?? 'octocat'}/${overrides.name}`,
  description: null,
  language: 'TypeScript',
  topics: [],
  visibility: 'public',
  isFork: false,
  isArchivedOnGitHub: false,
  lastPush: {
    at: new Date(LOADED_AT - daysSincePush * 86_400_000).toISOString(),
    hoursAgo: daysSincePush * 24,
  },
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
  ...overrides,
})

const repositories: PortfolioRepository[] = [
  createRepository(
    {
      id: 1,
      name: 'weather-station',
      description: 'Reads three sensors and draws the week on an e-ink display',
      language: 'Rust',
      priority: 'High',
      nextAction: 'Order the second humidity sensor and calibrate both',
      websiteUrl: 'https://weather.example.com/',
      cards: [
        {
          id: 'card-1',
          boardId: 'board-1',
          boardName: 'Side projects',
          owner: 'octocat',
          name: 'weather-station',
        },
      ],
      note: 'The first sensor reads 4 % too high.\nThe manual says how to correct it.',
      links: [
        { type: 'vercel', url: 'https://weather.vercel.app/' },
        { type: 'sentry', url: 'https://sentry.io/' },
      ],
      v1Plan: {
        definition: 'Anybody can build the station from the README.',
        steps: [
          { text: 'README.md lists the parts', done: true },
          { text: 'pnpm test passes on a fresh clone', done: false },
        ],
        proofUrl: null,
        releaseUrl: null,
        approvedAt: '2026-12-20T09:00:00Z',
        doneAt: null,
      },
    },
    0,
  ),
  createRepository(
    {
      id: 2,
      name: 'recipe-box',
      description: 'Recipes with a shopping list',
      visibility: 'private',
    },
    3,
  ),
  createRepository(
    {
      id: 3,
      name: 'eslint-config-of-a-friend',
      description: 'Shared ESLint configuration',
      language: 'JavaScript',
      isFork: true,
      priority: 'Low',
    },
    41,
  ),
  createRepository(
    {
      id: 4,
      owner: 'an-organization-with-a-long-name',
      name: 'a_repository_name_of_one_single_word_that_nobody_can_break_into_two_and_that_has_a_hundred_characters',
      description:
        'A name GitHub allows, and a description that is longer than any row on any screen has room for, so its end is cut off',
      language: 'Jupyter Notebook',
    },
    120,
  ),
  createRepository(
    {
      id: 5,
      name: 'old-blog',
      isArchivedOnGitHub: true,
      language: null,
    },
    1300,
  ),
]

const counts: OpenWorkById = Object.fromEntries(
  repositories.map(({ id, lastPush }) => [
    id,
    {
      openWork: {
        status: 'known',
        issues: id === 1 ? 1204 : id === 4 ? 1 : 0,
        pullRequests: id === 1 ? 12 : 0,
      },
      lastPush,
    },
  ]),
)

/** CI fails for two, one of them with bots alone for eight months. */
const defaultBranches: DefaultBranchById = {
  1: {
    defaultBranch: {
      status: 'known',
      ci: 'failing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-05-01T12:00:00Z',
        hoursAgo: 240 * 24,
      },
    },
  },
  2: {
    defaultBranch: {
      status: 'known',
      ci: 'passing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-12-24T12:00:00Z',
        hoursAgo: 3 * 24,
      },
    },
  },
  3: {
    defaultBranch: {
      status: 'known',
      ci: 'unavailable',
      lastHumanCommit: { status: 'not-found' },
    },
  },
  4: {
    defaultBranch: {
      status: 'known',
      ci: 'failing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-08-28T12:00:00Z',
        hoursAgo: 121 * 24,
      },
    },
  },
  5: {
    defaultBranch: {
      status: 'known',
      ci: 'none',
      lastHumanCommit: {
        status: 'found',
        at: '2023-06-06T12:00:00Z',
        hoursAgo: 1300 * 24,
      },
    },
  },
}

const meta = {
  title: 'Portfolio/RepositoryInbox',
  component: RepositoryInbox,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/inbox' } },
  },
  args: {
    portfolio: {
      repositories,
      openWorkById: Promise.resolve(counts),
      defaultBranchById: Promise.resolve(defaultBranches),
      loadedAt: LOADED_AT,
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof RepositoryInbox>

export default meta
type Story = StoryObj<typeof meta>

/** Five repositories without a stage. */
export const Default: Story = {}

/** The list before GitHub has counted issues and pull requests. */
export const CountsOnTheirWay: Story = {
  args: {
    portfolio: {
      repositories,
      openWorkById: new Promise<OpenWorkById>(() => undefined),
      defaultBranchById: new Promise<DefaultBranchById>(() => undefined),
      loadedAt: LOADED_AT,
    },
  },
}

/** GitHub answered for two of the five. */
export const SomeCountsUnavailable: Story = {
  args: {
    portfolio: {
      repositories,
      openWorkById: Promise.resolve({ 1: counts[1]!, 2: counts[2]! }),
      defaultBranchById: Promise.resolve({
        1: defaultBranches[1]!,
        2: defaultBranches[2]!,
      }),
      loadedAt: LOADED_AT,
    },
  },
}

/** Every repository has a stage. */
export const NothingInInbox: Story = {
  args: {
    portfolio: {
      repositories: repositories.map((repository) => ({
        ...repository,
        stage: 'Maintenance',
      })),
      openWorkById: Promise.resolve(counts),
      defaultBranchById: Promise.resolve(defaultBranches),
      loadedAt: LOADED_AT,
    },
  },
}

/** Two rows are selected: the bar offers a stage for both. */
export const Selection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'Select octocat/weather-station' }),
    )
    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'Select octocat/recipe-box' }),
    )
    await expect(canvas.getByText('2 selected')).toBeVisible()
  },
}

/** The details of a repository with a card, a note, links and a v1 plan. */
export const Details: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', {
        name: 'Details of octocat/weather-station',
      }),
    )
    const panel = await within(document.body).findByRole('dialog', {
      name: 'octocat/weather-station',
    })
    // It fades in
    await waitFor(async () => expect(panel).toBeVisible())
  },
}
