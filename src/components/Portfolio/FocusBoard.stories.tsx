/**
 * Focus Board Stories
 *
 * The page with repositories in every column. The saves are answered here:
 * a story runs without a Next.js server.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { toast, Toaster } from 'sonner'
import { expect, mocked, userEvent, waitFor, within } from 'storybook/test'

import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import {
  buildRepository,
  toDefaultBranches,
} from '@/tests/unit/portfolio-repository'

import { FocusBoard } from './FocusBoard'

const ON_BOARD = {
  boardId: 'board-1',
  boardName: 'Laststance',
  owner: 'laststance',
}

const REPOSITORIES = [
  buildRepository({
    id: 1,
    name: 'gitbox',
    stage: 'Active',
    priority: 'High',
    nextAction: 'Ship Focus Board and watch the first week of saves in Sentry',
    openWork: { status: 'known', issues: 14, pullRequests: 2 },
    defaultBranch: {
      status: 'known',
      ci: 'failing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-05-01T12:00:00Z',
        hoursAgo: 240 * 24,
      },
    },
    cards: [{ ...ON_BOARD, id: 'card-1', name: 'gitbox' }],
    v1Plan: {
      definition: 'Every repository has a stage.',
      steps: [
        { text: 'Repository Inbox', done: true },
        { text: 'Focus Board', done: false },
        { text: 'Project Cockpit', done: false },
      ],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: null,
    },
  }),
  buildRepository({
    id: 2,
    name: 'nsx',
    stage: 'Polish',
    nextAction: 'Write the README',
    cards: [{ ...ON_BOARD, id: 'card-2', name: 'nsx' }],
  }),
  buildRepository({ id: 3, name: 'create-react-app-vite', stage: 'Active' }),
  buildRepository({
    id: 4,
    name: 'use-app-state',
    stage: 'Waiting',
    nextAction: 'Wait for the review of React 19.3 support',
    openWork: { status: 'known', issues: 0, pullRequests: 1 },
    lastPush: { at: '2026-12-01T12:00:00Z', hoursAgo: 620 },
  }),
  buildRepository({
    id: 5,
    name: 'a-repository-whose-name-goes-on-and-on-without-an-end-in-sight',
    cards: [{ ...ON_BOARD, id: 'card-5', name: 'long' }],
    visibility: 'private',
  }),
  buildRepository({
    id: 6,
    owner: 'ryota-murakami',
    name: 'dotfiles',
    stage: 'Maintenance',
    priority: 'Low',
    lastPush: { at: '2025-12-01T12:00:00Z', hoursAgo: 9400 },
  }),
  buildRepository({ id: 7, name: 'skills', stage: 'Someday' }),
  buildRepository({
    id: 8,
    name: 'redux-storage-middleware',
    stage: 'Done',
    cards: [{ ...ON_BOARD, id: 'card-8', name: 'redux-storage-middleware' }],
  }),
  buildRepository({ id: 9, name: 'old-experiment', stage: 'Archived' }),
]

/** The page data of a story, with the counts already there. */
function toPortfolio(repositories: PortfolioRepository[]): Portfolio {
  return {
    repositories,
    openWorkById: Promise.resolve(
      Object.fromEntries(
        repositories.flatMap(({ id, lastPush, openWork }) =>
          openWork.status === 'known' ? [[id, { openWork, lastPush }]] : [],
        ),
      ),
    ),
    defaultBranchById: Promise.resolve(toDefaultBranches(repositories)),
    loadedAt: 1_798_000_000_000,
  }
}

const meta = {
  title: 'Portfolio/FocusBoard',
  component: FocusBoard,
  parameters: { layout: 'fullscreen' },
  args: { portfolio: toPortfolio(REPOSITORIES), leftOutCount: 1 },
  beforeEach: () => {
    // Sonner shows the toast of the story before in the next Toaster
    toast.dismiss()
    // The real action, on a database that stores everything
    mocked(withAuthResultRateLimit).mockImplementation(
      async (_limit, action) => ({
        success: true,
        data: await action(
          {
            from: () => ({ upsert: async () => ({ error: null }) }),
          } as never,
          { sub: 'user-1' } as never,
        ),
      }),
    )
  },
} satisfies Meta<typeof FocusBoard>

export default meta
type Story = StoryObj<typeof meta>

/** Three in `Now`, one that waits, and the rest. A press moves a card on. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const shipped = within(canvas.getByRole('region', { name: 'Shipped' }))
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ship laststance/nsx' }),
    )
    await expect(
      shipped.getByRole('heading', { name: 'laststance/nsx' }),
    ).toBeVisible()
  },
}

/** The counts are on their way, and the order by attention needs them. */
export const WaitingForCounts: Story = {
  args: {
    portfolio: {
      ...toPortfolio(
        REPOSITORIES.map((repository) => ({
          ...repository,
          openWork: { status: 'loading' as const },
        })),
      ),
      openWorkById: new Promise(() => undefined),
    },
  },
  parameters: {
    nextjs: { navigation: { query: { sort: 'needs-attention' } } },
  },
  play: async ({ canvas }) => {
    const now = within(canvas.getByRole('region', { name: 'Now' }))
    await expect(now.getByText('Loading counts…')).toBeVisible()
  },
}

/** The server refuses the save: the card is back, and the message says why. */
export const RefusedMove: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: false,
      error: 'Too many requests. Try again in a minute.',
    })
  },
  render: (args) => (
    <>
      <FocusBoard {...args} />
      <Toaster position="bottom-right" />
    </>
  ),
  play: async ({ canvas }) => {
    const waiting = within(canvas.getByRole('region', { name: 'Waiting' }))
    await userEvent.click(
      canvas.getByRole('button', { name: 'Start laststance/use-app-state' }),
    )
    await expect(
      await canvas.findByText('Too many requests. Try again in a minute.'),
    ).toBeInTheDocument()
    await expect(
      waiting.getByRole('heading', { name: 'laststance/use-app-state' }),
    ).toBeVisible()
  },
}

/** Its v1 plan is approved: the toast of the move offers to mark it done. */
export const ShippedWithOpenV1Plan: Story = {
  args: {
    portfolio: toPortfolio([
      // An id of its own, as below
      buildRepository({
        id: 201,
        name: 'redux-storage-middleware',
        stage: 'Polish',
        cards: [
          { ...ON_BOARD, id: 'card-201', name: 'redux-storage-middleware' },
        ],
        v1Plan: {
          definition: 'Redux state survives a reload.',
          steps: [
            { text: 'README', done: true },
            { text: 'v1.0.0 on npm', done: false },
          ],
          proofUrl: null,
          releaseUrl: null,
          approvedAt: '2026-12-26T09:00:00+00:00',
          doneAt: null,
        },
      }),
    ]),
  },
  render: (args) => (
    <>
      <FocusBoard {...args} />
      <Toaster richColors position="bottom-right" />
    </>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'Ship laststance/redux-storage-middleware',
      }),
    )
    // The toast fades in
    await waitFor(async () => {
      for (const name of ['Undo', 'Mark v1 Done']) {
        await expect(canvas.getByRole('button', { name })).toBeVisible()
      }
    })
  },
}

/** Six in `Now`: the page says by how many it is over the limit. */
export const OverTheLimit: Story = {
  args: {
    portfolio: toPortfolio(
      ['nsx', 'gitbox', 'skills', 'zen', 'corelive', 'lain'].map(
        (name, index) =>
          // Other ids than above: the stories share one store, and with it
          // the stages saved in it
          buildRepository({ id: index + 101, name, stage: 'Active' }),
      ),
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'Now is 1 over the limit. Move 1 repository to Waiting or Later.',
      ),
    ).toBeVisible()
  },
}

/** No repository has a card or a stage. */
export const Empty: Story = {
  args: { portfolio: toPortfolio([]) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Open Repository Inbox' }),
    ).toBeVisible()
  },
}

/** Two are picked: the bar stays at the bottom of the window. */
export const TwoPicked: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'Compare laststance/gitbox' }),
    )
    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'Compare laststance/skills' }),
    )
    await expect(canvas.getByRole('button', { name: 'Compare' })).toBeEnabled()
  },
}
