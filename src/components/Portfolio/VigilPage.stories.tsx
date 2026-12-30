/**
 * Vigil Stories
 *
 * The page `/vigil` with a repository in every lane, with none, while GitHub is
 * asked, and when it left something out. The facts are made up: a story runs
 * without a server.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'

import type { VigilFactsById, WeekState } from '@/lib/portfolio/vigil'
import { buildRepository } from '@/tests/unit/portfolio-repository'
import { buildVigilFacts } from '@/tests/unit/vigil-facts-builder'

import { VigilPage } from './VigilPage'

const LOADED_AT = Date.parse('2026-12-27T12:00:00Z')

const WEEK_LETTERS: Record<string, WeekState> = {
  a: 'active',
  b: 'bot',
  '?': 'unread',
}

/** `aa...bbbbbbb.`: a letter a week, the oldest first. */
const toWeeks = (drawn: string): WeekState[] =>
  Array.from(drawn, (letter) => WEEK_LETTERS[letter] ?? 'none')

const REPOSITORIES = [
  buildRepository({ id: 1, name: 'design-world' }),
  buildRepository({ id: 2, name: 'corelive', visibility: 'private' }),
  buildRepository({ id: 3, name: 'todomvc' }),
  buildRepository({ id: 4, name: 'lcn-registry' }),
  buildRepository({ id: 5, name: 'mui-storybook' }),
  buildRepository({ id: 6, name: 'clean-url' }),
  buildRepository({ id: 7, name: 'gitbox', stage: 'Active' }),
  buildRepository({ id: 8, name: 'old-blog', stage: 'Paused' }),
]

const FACTS: VigilFactsById = {
  1: buildVigilFacts({
    checks: { ci: 'failing', checkCount: 12, failingChecks: ['lint', 'E2E'] },
    commits: {
      pushedDaysAgo: 4,
      lastRealCommit: { at: '2026-11-20T12:00:00Z', daysAgo: 37 },
      weeks: toWeeks('aa..aaaabbbbb'),
    },
  }),
  2: buildVigilFacts({
    checks: { failingWorkflows: [{ name: 'E2E', event: 'schedule' }] },
    commits: { weeks: toWeeks('????aaaa.aaaa'), hasUnreadCommits: true },
  }),
  3: buildVigilFacts({
    openWork: {
      unansweredIssueCount: 3,
      oldestUnanswered: { author: 'octocat', daysAgo: 857 },
    },
    commits: { weeks: toWeeks('........aa...') },
  }),
  4: buildVigilFacts({
    checks: {
      failingAutomation: [{ name: 'Dependabot Updates', daysAgo: 14 }],
    },
  }),
  5: buildVigilFacts({ checks: { ci: 'none', checkCount: 0 } }),
  6: buildVigilFacts({
    commits: {
      pushedDaysAgo: 12,
      lastRealCommit: null,
      weeks: toWeeks('bbbbbbbbbbbb.'),
    },
  }),
  7: buildVigilFacts(),
  8: buildVigilFacts({ checks: { ci: 'failing', failingChecks: ['build'] } }),
}

const PORTFOLIO = {
  repositories: REPOSITORIES,
  openWorkById: Promise.resolve({}),
  defaultBranchById: Promise.resolve({}),
  loadedAt: LOADED_AT,
}

const meta = {
  title: 'Portfolio/VigilPage',
  component: VigilPage,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/vigil' } },
  },
  args: { portfolio: PORTFOLIO, factsById: Promise.resolve(FACTS) },
  tags: ['autodocs'],
} satisfies Meta<typeof VigilPage>

export default meta
type Story = StoryObj<typeof meta>

// Value: protects=every lane has its title, its number and its reasons, and a paused repository is in none; fails_when=a lane or the count is wrong; why_new=new page; seam=made-up facts; no_claim=what GitHub answers
/** A repository in every lane. */
export const EveryLane: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText('6 need attention · 2 quiet')
    for (const [title, reason] of [
      ['Build red 2', '2 of 12 checks failing: lint, E2E'],
      ['Someone is waiting 1', '@octocat waiting 857d, 2 more'],
      ['Automation broken 1', 'Dependabot Updates failing 14d'],
      ['CI blind 1', 'No CI'],
      [
        "Looks maintained — isn't 1",
        'Pushed 12d ago, no real commit in 13 weeks',
      ],
    ] as const) {
      await expect(
        within(canvas.getByRole('region', { name: title })).getByText(reason),
      ).toBeVisible()
    }
    await expect(
      canvas.getByRole('img', {
        name: '13 weeks, oldest first: 4 not read, 4 active, 1 without work, 4 active',
      }),
    ).toBeVisible()
  },
}

// Value: protects=an empty lane stays and says what that means; fails_when=it goes, or claims something GitHub did not say; why_new=new page; seam=as above; no_claim=none beyond protects
/** Nothing needs a look. */
export const NothingToTriage: Story = {
  args: {
    factsById: Promise.resolve(
      Object.fromEntries(REPOSITORIES.map(({ id }) => [id, buildVigilFacts()])),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText('0 need attention · 8 quiet')
    for (const sentence of [
      'Every build is green',
      'Nobody is waiting on a reply',
      'No automation is failing',
      'Every repository pushed to in 90 days has CI',
      'Every fresh-looking repository is fresh',
    ]) {
      await expect(canvas.getByText(sentence)).toBeVisible()
    }
  },
}

// Value: protects=an empty lane is no good news while a repository above matches it too; fails_when=it says "Nobody is waiting on a reply" under a row that says "Also: Someone is waiting"; why_new=found in the review of the page; seam=as above; no_claim=none beyond protects
/** One repository that is in two lanes, and listed in the first. */
export const ListedAbove: Story = {
  args: {
    portfolio: { ...PORTFOLIO, repositories: REPOSITORIES.slice(0, 1) },
    factsById: Promise.resolve({
      1: buildVigilFacts({
        checks: { ci: 'failing', failingChecks: ['lint'] },
        openWork: { outsidePullRequestCount: 1 },
      }),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const waiting = await canvas.findByRole('region', {
      name: 'Someone is waiting 0',
    })
    await expect(waiting).toHaveTextContent(
      'The repository that matches is listed above',
    )
    await expect(canvas.queryByText('Nobody is waiting on a reply')).toBeNull()
    await expect(canvas.getByText('No automation is failing')).toBeVisible()
  },
}

// Value: protects=an account without a repository to look after is told so, and no lane says that all is well; fails_when=the lanes are drawn for nothing; why_new=new page; seam=as above; no_claim=none beyond protects
/** Only forks, or nothing at all. */
export const NoRepositories: Story = {
  args: {
    portfolio: { ...PORTFOLIO, repositories: [] },
    factsById: Promise.resolve({}),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByText(/There is no repository to look after\./),
    ).toBeVisible()
    await expect(canvas.queryByRole('region')).toBeNull()
  },
}

// Value: protects=nothing is guessed while GitHub is asked: no lane, no 0; fails_when=the lanes are drawn empty until the answer is there; why_new=new page; seam=an answer that never comes; no_claim=none beyond protects
/** The facts are on their way. */
export const Loading: Story = {
  args: { factsById: new Promise<VigilFactsById>(() => undefined) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toHaveTextContent(
      "Loading GitHub's answers…",
    )
    await expect(canvas.queryByRole('region')).toBeNull()
  },
}

// Value: protects=the repositories GitHub left out are counted, and one whose other answer is there keeps its lane; fails_when=they are called quiet or the notice is missing; why_new=new page; seam=made-up facts; no_claim=none beyond protects
/** GitHub gave no checks for all but two repositories. */
export const MissingAnswers: Story = {
  args: {
    factsById: Promise.resolve(
      Object.fromEntries(
        Object.entries(FACTS).map(([id, facts]) => [
          id,
          ['1', '7'].includes(id)
            ? facts
            : { ...facts, checks: { status: 'unavailable' } },
        ]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByText(/GitHub did not answer for 3 repositories\./),
    ).toBeVisible()
    await expect(canvas.getByText('3 need attention · 2 quiet')).toBeVisible()
    await expect(
      canvas.getAllByText('None among the repositories GitHub answered for'),
    ).toHaveLength(2)
  },
}

// Value: protects=E opens and closes the quiet list and J reaches its rows; fails_when=a key does nothing, or the focus is lost with a row; why_new=new keys; seam=as above; no_claim=keys under a dialog, see vigil.spec.ts
/** The page by keyboard. */
export const ByKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const quietButton = await canvas.findByRole('button', {
      name: '2 quiet, nothing to triage',
    })
    await userEvent.keyboard('j')
    await expect(
      canvas.getByRole('button', { name: 'Details of laststance/corelive' }),
    ).toHaveFocus()
    await userEvent.keyboard('e')
    await expect(quietButton).toHaveAttribute('aria-expanded', 'true')
    for (let row = 0; row < 7; row += 1) await userEvent.keyboard('j')
    await expect(
      canvas.getByRole('button', { name: 'Details of laststance/old-blog' }),
    ).toHaveFocus()
    await userEvent.keyboard('e')
    await expect(quietButton).toHaveAttribute('aria-expanded', 'false')
    await expect(quietButton).toHaveFocus()
  },
}
