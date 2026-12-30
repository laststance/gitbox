/**
 * Project Cockpit Stories
 *
 * The page with made-up repositories: every state of a v1 plan, a name that
 * nobody can break into two words, a card whose repository is gone. A save
 * needs a session, so a stage or a note goes back here.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import type { V1Plan } from '@/lib/models/domain'
import type {
  DefaultBranchById,
  OpenWorkById,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'

import { ProjectCockpit } from './ProjectCockpit'

const LOADED_AT = Date.parse('2026-12-27T12:00:00Z')

/** GitHub allows 100 characters, and none of them has to be a hyphen. */
const LONG_NAME =
  'a_repository_name_of_one_single_word_that_nobody_can_break_into_two_and_that_has_a_hundred_characters'

const createRepository = (
  overrides: Partial<PortfolioRepository> & { id: number; name: string },
  daysSincePush: number,
): PortfolioRepository => ({
  owner: 'octocat',
  fullName: `octocat/${overrides.name}`,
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
  stage: 'Active',
  priority: 'Normal',
  nextAction: '',
  cards: [
    {
      id: `card-${overrides.id}`,
      boardId: 'board-1',
      boardName: 'Side projects',
      owner: 'octocat',
      name: overrides.name,
    },
  ],
  note: '',
  links: [],
  v1Plan: null,
  ...overrides,
})

const plan: V1Plan = {
  definition: 'Anybody can build the station from the README.',
  steps: [
    { text: 'README.md lists the parts', done: true },
    { text: 'pnpm test passes on a fresh clone', done: false },
  ],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: '2026-12-20T09:00:00Z',
  doneAt: null,
}

const repositories: PortfolioRepository[] = [
  createRepository(
    {
      id: 1,
      name: 'weather-station',
      priority: 'High',
      nextAction: 'Order the second humidity sensor and calibrate both',
      note: 'The first sensor reads 4 % too high.\nThe manual says how to correct it.',
      links: [
        { type: 'vercel', url: 'https://weather.vercel.app/' },
        { type: 'supabase', url: 'https://supabase.com/dashboard' },
        { type: 'sentry', url: 'https://sentry.io/' },
        { type: 'status-page', url: 'https://status.example.com/' },
      ],
      v1Plan: plan,
    },
    0,
  ),
  createRepository(
    {
      id: 2,
      name: 'recipe-box',
      visibility: 'private',
      stage: 'Polish',
      websiteUrl: 'https://recipes.example.com/',
      v1Plan: { ...plan, approvedAt: null },
    },
    3,
  ),
  createRepository({ id: 3, name: LONG_NAME, stage: 'Waiting' }, 41),
  createRepository(
    {
      id: 4,
      name: 'old-blog',
      stage: 'Maintenance',
      v1Plan: {
        ...plan,
        steps: [{ text: 'It is online', done: true }],
        doneAt: '2026-12-21T09:00:00Z',
      },
    },
    130,
  ),
  createRepository({ id: 5, name: 'someday', stage: 'Someday' }, 200),
]

const counts: OpenWorkById = Object.fromEntries(
  repositories.map(({ id, lastPush }) => [
    id,
    {
      openWork: {
        status: 'known',
        issues: id === 1 ? 1204 : 0,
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
      ci: 'failing',
      lastHumanCommit: { status: 'not-found' },
    },
  },
  4: {
    defaultBranch: {
      status: 'known',
      ci: 'none',
      lastHumanCommit: {
        status: 'found',
        at: '2026-08-19T12:00:00Z',
        hoursAgo: 130 * 24,
      },
    },
  },
  5: {
    defaultBranch: {
      status: 'known',
      ci: 'passing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-06-10T12:00:00Z',
        hoursAgo: 200 * 24,
      },
    },
  },
}

const meta = {
  title: 'Portfolio/ProjectCockpit',
  component: ProjectCockpit,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/cockpit' } },
  },
  args: {
    portfolio: {
      repositories,
      openWorkById: Promise.resolve(counts),
      defaultBranchById: Promise.resolve(defaultBranches),
      loadedAt: LOADED_AT,
    },
    cardsWithoutRepository: [
      {
        id: 'card-9',
        boardId: 'board-1',
        boardName: 'Side projects',
        owner: 'octocat',
        name: 'deleted-long-ago',
      },
    ],
    customLinkTypes: [{ value: 'status-page', label: 'Status Page' }],
    userId: 'user-1',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof ProjectCockpit>

export default meta
type Story = StoryObj<typeof meta>

/** The active repositories. */
export const Default: Story = {}

/** Everything on a board, with the card whose repository is gone. */
export const AllCards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'All cards 6' }))
    await expect(
      canvas.getByRole('heading', { name: 'octocat/deleted-long-ago' }),
    ).toBeVisible()
  },
}

/** The cards before GitHub has counted issues and pull requests. */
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

/** GitHub answered for one of the five. */
export const SomeCountsUnavailable: Story = {
  args: {
    portfolio: {
      repositories,
      openWorkById: Promise.resolve({ 1: counts[1]! }),
      defaultBranchById: Promise.resolve({ 1: defaultBranches[1]! }),
      loadedAt: LOADED_AT,
    },
  },
}

/** No repository is on a board. */
export const NoCards: Story = {
  args: {
    portfolio: {
      repositories: [],
      openWorkById: Promise.resolve({}),
      defaultBranchById: Promise.resolve({}),
      loadedAt: LOADED_AT,
    },
    cardsWithoutRepository: [],
  },
}

/** The details, with the services in their groups. */
export const Details: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', {
        name: 'Details of octocat/weather-station',
      }),
    )
    const details = await within(document.body).findByRole('dialog', {
      name: 'octocat/weather-station',
    })
    const service = within(details).getByRole('link', {
      name: 'Status Page · status.example.com',
    })
    // The panel fades in
    await waitFor(async () => expect(service).toBeVisible())
  },
}

/** A name of one long word breaks inside its card and pushes nothing out. */
export const NameThatCannotBreak: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const readBox = (element: HTMLElement): DOMRect =>
      element.getBoundingClientRect()
    const cardOf = (name: string): HTMLElement =>
      canvas
        .getByRole('button', { name: `Details of octocat/${name}` })
        .closest('li')!

    // The long word stays inside the card, and so does the health beside it
    const longCard = cardOf(LONG_NAME)
    const health = within(longCard).getByText('Review')
    await expect(readBox(health).right).toBeLessThanOrEqual(
      readBox(longCard).right,
    )
    await expect(longCard.scrollWidth).toBe(longCard.clientWidth)
    // An ordinary name stands on one line, as high as the word beside it
    const ordinary = within(cardOf('recipe-box')).getByRole('heading')
    await expect(readBox(ordinary).height).toBeLessThan(30)
  },
}
