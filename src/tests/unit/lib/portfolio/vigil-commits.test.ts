/**
 * Unit Tests: which commits are work, and the 13 weeks of the band
 *
 * A bot, a dependency update and one edit made in many repositories move the
 * last push of a repository and are no work on it.
 *
 * @see src/lib/portfolio/vigil-commits.ts
 */

import { describe, expect, test, vi } from 'vitest'

import type { CommitFacts, WeekState } from '@/lib/portfolio/vigil'
import {
  readCommitFacts,
  type ReadCommit,
  type ReadHistory,
} from '@/lib/portfolio/vigil-commits'

vi.mock('@/lib/axios-github', () => ({ createGitHubAxios: vi.fn() }))

const NOW = Date.parse('2026-12-30T12:00:00Z')
const DAY_MS = 86_400_000
const PERSON = {
  name: 'Octo Cat',
  email: 'octocat@example.com',
  user: { login: 'octocat' },
}
const DEPENDABOT = {
  name: 'dependabot[bot]',
  email: '49699333+dependabot[bot]@users.noreply.github.com',
  user: { login: 'dependabot[bot]' },
}

const daysBefore = (days: number): string =>
  new Date(NOW - days * DAY_MS).toISOString()

/** A commit of a person that is work, unless the test says otherwise. */
const buildCommit = (
  daysAgo: number,
  overrides: Partial<ReadCommit> = {},
): ReadCommit => ({
  committedDate: daysBefore(daysAgo),
  messageHeadline: `feat: something new on day ${daysAgo}`,
  author: PERSON,
  ...overrides,
})

/** The facts of one repository with these commits, pushed to with the newest. */
function readOne(
  commits: readonly ReadCommit[] | null,
  overrides: Partial<ReadHistory> = {},
): CommitFacts {
  const facts = readCommitFacts(
    new Map([
      [
        7,
        {
          pushedAt: commits?.[0]?.committedDate ?? daysBefore(1),
          commits,
          commitCount: commits?.length ?? 0,
          ...overrides,
        },
      ],
    ]),
    NOW,
  ).get(7)
  if (!facts) throw new Error('No facts')
  return facts
}

/** `....a...bbbb.`: a letter a week, the oldest first. */
const drawWeeks = (weeks: readonly WeekState[]): string =>
  weeks
    .map((state) => ({ active: 'a', bot: 'b', none: '.', unread: '?' })[state])
    .join('')

describe('the last real commit', () => {
  // Value: protects=what counts as work; fails_when=an update or a release passes for work, or a person's work for a chore; why_new=stricter than the last human commit of the other pages; seam=none; no_claim=bots without the mark [bot], see default-branches.test.ts
  test.each([
    { messageHeadline: 'feat: add a page', isReal: true },
    { messageHeadline: 'chore: tidy the scripts', isReal: true },
    {
      messageHeadline: 'Merge pull request #7 from octocat/feature',
      isReal: true,
    },
    { messageHeadline: 'chore(deps): bump react from 19 to 20', isReal: false },
    {
      messageHeadline: 'build(deps-dev): bump vite from 7 to 8',
      isReal: false,
    },
    {
      messageHeadline: 'Merge pull request #8 from octocat/dependabot/npm/vite',
      isReal: false,
    },
    { messageHeadline: 'Bump actions/checkout from 5 to 6', isReal: false },
    { messageHeadline: 'chore(release): v1.2.0', isReal: false },
  ])(
    '"$messageHeadline" of a person is work: $isReal',
    ({ messageHeadline, isReal }) => {
      expect(
        readOne([buildCommit(3, { messageHeadline })]).lastRealCommit !== null,
      ).toBe(isReal)
    },
  )

  // Value: protects=a bot hides nothing: the work behind its commits is found; fails_when=the first commit is taken as it is; why_new=as above; seam=none; no_claim=none beyond protects
  test('is the one behind the commits of a bot', () => {
    const facts = readOne([
      buildCommit(1, { author: DEPENDABOT }),
      buildCommit(8, { author: DEPENDABOT }),
      buildCommit(30),
    ])
    expect(facts.lastRealCommit).toEqual({ at: daysBefore(30), daysAgo: 30 })
  })

  // Value: protects=the newest by date: GitHub follows parents, so an older commit can stand first; fails_when=the first of the list is taken; why_new=seen in one real repository; seam=none; no_claim=none beyond protects
  test('is found by date, not by its place in the list', () => {
    expect(
      readOne([buildCommit(40), buildCommit(5), buildCommit(50)]).lastRealCommit
        ?.daysAgo,
    ).toBe(5)
  })

  // Value: protects=a commit GitHub names no author for may be a person's; fails_when=it is dropped or breaks the page; why_new=the schema allows null; seam=none; no_claim=none beyond protects
  test('can be one without an author, and one from a clock ahead of ours', () => {
    expect(
      readOne([buildCommit(-0.5, { author: null })]).lastRealCommit?.daysAgo,
    ).toBe(0)
  })
})

describe('a sweep', () => {
  /** One edit in repositories 1, 2, 3 …, so many minutes after each other. */
  function sweep(
    minutesApart: number[],
    daysAgo = 2,
  ): Map<number, ReadHistory> {
    return new Map(
      minutesApart.map((minutes, index): [number, ReadHistory] => {
        const commit = buildCommit(daysAgo - minutes / (24 * 60), {
          messageHeadline:
            index === 0 ? 'ci: pin the runner ' : 'ci: pin the runner',
        })
        return [
          index + 1,
          {
            pushedAt: commit.committedDate,
            commits: [commit, buildCommit(40 + index)],
            commitCount: 2,
          },
        ]
      }),
    )
  }
  const lastRealDays = (historyById: Map<number, ReadHistory>): number[] =>
    [...readCommitFacts(historyById, NOW).values()].map(
      ({ lastRealCommit }) => lastRealCommit?.daysAgo ?? -1,
    )

  // Value: protects=one edit made in three repositories within ten minutes is no work on any of them; fails_when=the number, the window or the trimming changes; why_new=new rule; seam=none; no_claim=a sweep over days
  test('of three repositories within ten minutes counts for none of them', () => {
    expect(lastRealDays(sweep([0, 5, 10]))).toEqual([40, 41, 42])
  })

  // Value: protects=two repositories, or three over a longer time, are work; fails_when=the same words alone make a sweep, as "init" does; why_new=as above; seam=none; no_claim=none beyond protects
  test.each([
    { name: 'two repositories', minutesApart: [0, 5] },
    { name: 'three within eleven minutes', minutesApart: [0, 5, 11] },
  ])('is not made by $name', ({ minutesApart }) => {
    expect(Math.max(...lastRealDays(sweep(minutesApart)))).toBeLessThan(3)
  })

  // Value: protects=only the commits inside the ten minutes are left out; fails_when=every commit with that headline is, whatever its day; why_new=Vigil dropped them all; seam=none; no_claim=none beyond protects
  test('leaves a commit with the same headline on another day as work', () => {
    const historyById = sweep([0, 5, 10])
    historyById.set(9, {
      pushedAt: daysBefore(12),
      commits: [buildCommit(12, { messageHeadline: 'ci: pin the runner' })],
      commitCount: 1,
    })
    expect(
      readCommitFacts(historyById, NOW).get(9)?.lastRealCommit?.daysAgo,
    ).toBe(12)
  })
})

describe('the 13 weeks', () => {
  // Value: protects=each day belongs to the right week, up to the first and the last; fails_when=an index is off by one; why_new=new band; seam=none; no_claim=how it is drawn
  test.each([
    { daysAgo: 0, weeks: '............a' },
    { daysAgo: 6, weeks: '............a' },
    { daysAgo: 7, weeks: '...........a.' },
    { daysAgo: 90, weeks: 'a............' },
  ])(
    'a real commit $daysAgo days ago stands at $weeks',
    ({ daysAgo, weeks }) => {
      expect(drawWeeks(readOne([buildCommit(daysAgo)]).weeks)).toBe(weeks)
    },
  )

  // Value: protects=the band shows from when to when only bots kept a repository alive; fails_when=weeks before the last work, or after the last push, are drawn as bots; why_new=new band; seam=none; no_claim=none beyond protects
  test('are "bots only" from the last work to the last push', () => {
    const facts = readOne([
      buildCommit(16, { author: DEPENDABOT }),
      buildCommit(50),
      buildCommit(80),
    ])
    expect(drawWeeks(facts.weeks)).toBe('.a...abbbbb..')
  })

  // Value: protects=a push within a week of the work is that work; fails_when=the limit of 7 days moves; why_new=as above; seam=none; no_claim=none beyond protects
  test('hold no bots when the push came within a week of the work', () => {
    expect(
      drawWeeks(readOne([buildCommit(20)], { pushedAt: daysBefore(14) }).weeks),
    ).toBe('..........a..')
  })

  // Value: protects=without any work every week up to the push is of bots; fails_when=it is drawn as a quiet repository, as Vigil did; why_new=as above; seam=none; no_claim=none beyond protects
  test('are all "bots only" up to the push without any work', () => {
    expect(
      drawWeeks(readOne([buildCommit(8, { author: DEPENDABOT })]).weeks),
    ).toBe('bbbbbbbbbbbb.')
  })

  // Value: protects=weeks nobody read are not drawn as weeks without work; fails_when=the first 100 commits are taken for all; why_new=Vigil did it for 13 repositories; seam=none; no_claim=none beyond protects
  test('are "not read" before the oldest commit when there were more', () => {
    const facts = readOne([buildCommit(1), buildCommit(20)], {
      commitCount: 180,
    })
    expect(drawWeeks(facts.weeks)).toBe('??????????a.a')
    expect(facts.hasUnreadCommits).toBe(true)
  })

  // Value: protects=an empty repository is judged by nothing: GitHub gives the day it was made as its last push; fails_when=it lands in "CI blind" and "Looks maintained"; why_new=four real repositories; seam=none; no_claim=none beyond protects
  test('are empty for a repository without a commit, which nobody has pushed to', () => {
    const facts = readOne(null, { pushedAt: daysBefore(3) })
    expect(facts.pushedDaysAgo).toBeNull()
    expect(facts.lastRealCommit).toBeNull()
    expect(drawWeeks(facts.weeks)).toBe('.............')
  })
})
