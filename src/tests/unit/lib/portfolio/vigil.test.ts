/**
 * Unit Tests: the lanes of the page `/vigil`
 *
 * Which lane a repository stands in, what its row says, who comes first, and
 * what the page claims when GitHub left something out.
 *
 * @see src/lib/portfolio/vigil.ts
 */

import { describe, expect, test } from 'vitest'

import type { Stage } from '@/lib/portfolio/model'
import {
  buildVigilLanes,
  describeWeeks,
  isOnVigil,
  matchVigilLanes,
  type VigilFacts,
  type VigilFactsById,
  type VigilLaneId,
} from '@/lib/portfolio/vigil'

import { buildRepository } from '../../portfolio-repository'
import { buildVigilFacts } from '../../vigil-facts-builder'

/** The reason a repository gives for one lane, `undefined` outside of it. */
const readReason = (
  facts: VigilFacts,
  laneId: VigilLaneId,
): string | undefined =>
  matchVigilLanes(facts).find(({ id }) => id === laneId)?.reason

/** The lanes with the names of their rows, empty ones left out. */
function listLanes(
  repositories: Parameters<typeof buildVigilLanes>[0],
  factsById: VigilFactsById,
): Partial<Record<VigilLaneId, string[]>> {
  return Object.fromEntries(
    buildVigilLanes(repositories, factsById)
      .lanes.filter(({ entries }) => entries.length > 0)
      .map(({ id, entries }) => [
        id,
        entries.map(({ repository }) => repository.name),
      ]),
  )
}

const REAL_COMMIT_AT = '2026-10-01T12:00:00Z'

describe('Build red', () => {
  // Value: protects=the row names what failed and how much of the checks that is; fails_when=a check is named twice, or the count is of names and not of checks; why_new=new lane; seam=none; no_claim=which checks GitHub counts, see vigil-facts.test.ts
  test.each([
    {
      failingChecks: ['lint'],
      checkCount: 4,
      reason: '1 of 4 checks failing: lint',
    },
    {
      failingChecks: ['build'],
      checkCount: 1,
      reason: '1 of 1 check failing: build',
    },
    {
      failingChecks: ['build', 'build'],
      checkCount: 9,
      reason: '2 of 9 checks failing: build',
    },
    {
      failingChecks: ['lint', 'test', 'e2e', 'docs'],
      checkCount: 9,
      reason: '4 of 9 checks failing: lint, test +2',
    },
  ])(
    'says "$reason" for $failingChecks',
    ({ failingChecks, checkCount, reason }) => {
      const facts = buildVigilFacts({
        checks: { ci: 'failing', failingChecks, checkCount },
      })
      expect(readReason(facts, 'build-red')).toBe(reason)
    },
  )

  // Value: protects=a build GitHub calls failed is red also when no read check failed (cancelled, or behind the first 100); fails_when=the row says "0 of 120 checks failing" or the lane loses it; why_new=the issue does not name the case; seam=none; no_claim=none beyond protects
  test('says "CI failing" when no check that was read has failed', () => {
    const facts = buildVigilFacts({
      checks: { ci: 'failing', failingChecks: [], checkCount: 120 },
    })
    expect(readReason(facts, 'build-red')).toBe('CI failing')
  })

  // Value: protects=a workflow that failed on a schedule is red although the checks pass; fails_when=only statusCheckRollup is asked, as the badge CI failing does; why_new=new lane; seam=none; no_claim=none beyond protects
  test('says which workflow failed and what started it when the checks pass', () => {
    const facts = buildVigilFacts({
      checks: {
        ci: 'passing',
        failingWorkflows: [
          { name: 'E2E', event: 'schedule' },
          { name: 'Nightly', event: 'workflow_dispatch' },
        ],
      },
    })
    expect(readReason(facts, 'build-red')).toBe(
      'E2E failing (schedule), 1 more',
    )
  })
})

describe('Someone is waiting', () => {
  // Value: protects=the row names who has waited longest and how many more; fails_when=the count includes the one that is named, or a pull request hides the person; why_new=new lane; seam=none; no_claim=who is an outsider, see vigil-facts.test.ts
  test.each([
    {
      openWork: {
        unansweredIssueCount: 3,
        oldestUnanswered: { author: 'octocat', daysAgo: 857 },
        outsidePullRequestCount: 1,
      },
      reason: '@octocat waiting 857d, 2 more',
    },
    {
      openWork: {
        unansweredIssueCount: 1,
        oldestUnanswered: { author: 'octocat', daysAgo: 0 },
      },
      reason: '@octocat waiting <1d',
    },
    {
      openWork: { outsidePullRequestCount: 1 },
      reason: '1 outside pull request open',
    },
    {
      openWork: { outsidePullRequestCount: 2 },
      reason: '2 outside pull requests open',
    },
  ])('says "$reason"', ({ openWork, reason }) => {
    expect(readReason(buildVigilFacts({ openWork }), 'waiting')).toBe(reason)
  })
})

describe('Automation broken', () => {
  // Value: protects=a failed update of Dependabot is named with its age and does not make the build red; fails_when=it is filed under Build red; why_new=new lane; seam=none; no_claim=none beyond protects
  test('names the automation that failed, and the build stays green', () => {
    const facts = buildVigilFacts({
      checks: {
        failingAutomation: [
          { name: 'Dependabot Updates', daysAgo: 14 },
          { name: 'CodeQL', daysAgo: 2 },
        ],
      },
    })
    expect(matchVigilLanes(facts)).toEqual([
      {
        id: 'automation-broken',
        title: 'Automation broken',
        reason: 'Dependabot Updates failing 14d, 1 more',
      },
    ])
  })
})

describe('CI blind', () => {
  // Value: protects=the 90 days: a repository somebody works on without CI is listed, an old one is not; fails_when=the limit moves by a day, or old repositories without CI fill the page again (169 of 236); why_new=new lane; seam=none; no_claim=none beyond protects
  test.each([
    { pushedDaysAgo: 89, reason: 'No CI' },
    { pushedDaysAgo: 90, reason: undefined },
    { pushedDaysAgo: null, reason: undefined },
  ])(
    'without CI and pushed to $pushedDaysAgo days ago, the reason is $reason',
    ({ pushedDaysAgo, reason }) => {
      const facts = buildVigilFacts({
        checks: { ci: 'none', checkCount: 0 },
        commits: { pushedDaysAgo },
      })
      expect(readReason(facts, 'ci-blind')).toBe(reason)
    },
  )

  // Value: protects=a check that never comes back is named with its age; fails_when=a pending check is taken for CI that works; why_new=new lane; seam=none; no_claim=the limit of 2 days, see vigil-facts.test.ts
  test('names the check that has been pending', () => {
    const facts = buildVigilFacts({
      checks: {
        ci: 'pending',
        pendingCheck: { name: 'Chromatic', daysAgo: 284 },
      },
    })
    expect(readReason(facts, 'ci-blind')).toBe('Chromatic pending 284d')
  })
})

describe("Looks maintained — isn't", () => {
  // Value: protects=the 21 days on both sides, so a push that is the last real commit is never listed; fails_when=either limit moves by a day; why_new=new lane; seam=none; no_claim=which commits are real, see vigil-commits.test.ts
  test.each([
    { pushedDaysAgo: 20, realDaysAgo: 21, isListed: true },
    { pushedDaysAgo: 20, realDaysAgo: 20, isListed: false },
    { pushedDaysAgo: 21, realDaysAgo: 21, isListed: false },
    { pushedDaysAgo: 21, realDaysAgo: 80, isListed: false },
  ])(
    'pushed to $pushedDaysAgo days ago with a real commit $realDaysAgo days ago: listed is $isListed',
    ({ pushedDaysAgo, realDaysAgo, isListed }) => {
      const facts = buildVigilFacts({
        commits: {
          pushedDaysAgo,
          lastRealCommit: { at: REAL_COMMIT_AT, daysAgo: realDaysAgo },
        },
      })
      expect(readReason(facts, 'looks-maintained') !== undefined).toBe(isListed)
    },
  )

  // Value: protects=the row says how old both are, and does not claim 13 weeks when only 100 commits were read; fails_when=a repository without any real commit is called quiet, as Vigil did, or the text says more than was read; why_new=new lane; seam=none; no_claim=none beyond protects
  test.each([
    {
      commits: {
        pushedDaysAgo: 4,
        lastRealCommit: { at: REAL_COMMIT_AT, daysAgo: 61 },
      },
      reason: 'Pushed 4d ago, last real commit 2mo ago',
    },
    {
      commits: { pushedDaysAgo: 4, lastRealCommit: null },
      reason: 'Pushed 4d ago, no real commit in 13 weeks',
    },
    {
      commits: {
        pushedDaysAgo: 0,
        lastRealCommit: null,
        hasUnreadCommits: true,
      },
      reason: 'Pushed <1d ago, none of the last 100 commits is real',
    },
  ])('says "$reason"', ({ commits, reason }) => {
    expect(readReason(buildVigilFacts({ commits }), 'looks-maintained')).toBe(
      reason,
    )
  })
})

describe('buildVigilLanes', () => {
  // Value: protects=each repository stands in one place, the first lane it matches, and the row names the others; fails_when=it is listed twice or a lane is lost; why_new=new page; seam=none; no_claim=none beyond protects
  test('puts a repository into the first lane it matches and names the others', () => {
    // Arrange
    const repository = buildRepository({ id: 1, name: 'busy' })
    const facts = buildVigilFacts({
      checks: {
        ci: 'failing',
        failingChecks: ['lint'],
        failingAutomation: [{ name: 'Dependabot Updates', daysAgo: 3 }],
      },
      commits: { pushedDaysAgo: 2, lastRealCommit: null },
    })

    // Act
    const { lanes, quiet } = buildVigilLanes([repository], { 1: facts })

    // Assert
    expect(lanes.map(({ id, entries }) => [id, entries.length])).toEqual([
      ['build-red', 1],
      ['waiting', 0],
      ['automation-broken', 0],
      ['ci-blind', 0],
      ['looks-maintained', 0],
    ])
    expect(lanes[0]?.entries[0]?.also).toEqual([
      'Automation broken',
      "Looks maintained — isn't",
    ])
    expect(quiet).toEqual([])
    // Else the page would say "No automation is failing" under it
    expect(lanes.map(({ listedAboveCount }) => listedAboveCount)).toEqual([
      0, 0, 1, 0, 1,
    ])
  })

  // Value: protects=what needs the owner most stands first, over all lanes a repository matches; fails_when=the points or their limits change, or equal ones jump around; why_new=new order; seam=none; no_claim=whether the points are wise
  test('orders a lane by its points, then by name', () => {
    // Arrange: 40, 40, 40 + 25, 40 + 12, 40 + 20 + 35 + 20
    const names = ['b-red', 'a-red', 'worked-on', 'automation', 'waiting']
    const repositories = names.map((name, index) =>
      buildRepository({ id: index + 1, name }),
    )
    const red = { ci: 'failing' as const, failingChecks: ['lint'] }
    const old = {
      pushedDaysAgo: 60,
      lastRealCommit: { at: REAL_COMMIT_AT, daysAgo: 60 },
    }
    const factsById = {
      1: buildVigilFacts({ checks: red, commits: old }),
      2: buildVigilFacts({ checks: red, commits: old }),
      3: buildVigilFacts({
        checks: red,
        commits: {
          pushedDaysAgo: 2,
          lastRealCommit: { at: REAL_COMMIT_AT, daysAgo: 2 },
        },
      }),
      4: buildVigilFacts({
        checks: {
          ...red,
          failingAutomation: [{ name: 'Dependabot Updates', daysAgo: 1 }],
        },
        commits: old,
      }),
      5: buildVigilFacts({
        checks: red,
        openWork: {
          unansweredIssueCount: 1,
          oldestUnanswered: { author: 'octocat', daysAgo: 4000 },
          outsidePullRequestCount: 1,
        },
        commits: old,
      }),
    }

    // Act & Assert
    expect(listLanes(repositories, factsById)).toEqual({
      'build-red': ['waiting', 'worked-on', 'automation', 'a-red', 'b-red'],
    })
  })

  // Value: protects=a longer gap between work and push comes first in "Looks maintained", up to a limit; fails_when=the gap is not counted, or a missing commit counts as none; why_new=new order; seam=none; no_claim=none beyond protects
  test('puts the repository without any real commit before one with a shorter gap', () => {
    const repositories = [
      buildRepository({ id: 1, name: 'a-month' }),
      buildRepository({ id: 2, name: 'never' }),
    ]
    expect(
      listLanes(repositories, {
        1: buildVigilFacts({
          commits: {
            pushedDaysAgo: 1,
            lastRealCommit: { at: REAL_COMMIT_AT, daysAgo: 30 },
          },
        }),
        2: buildVigilFacts({
          commits: { pushedDaysAgo: 1, lastRealCommit: null },
        }),
      }),
    ).toEqual({ 'looks-maintained': ['never', 'a-month'] })
  })

  // Value: protects=a repository the owner set aside asks for nothing, also when GitHub is silent about it; fails_when=a stage is forgotten, or a silent GitHub turns it into an unanswered one; why_new=new page; seam=none; no_claim=none beyond protects
  test.each<{ stage: Stage; isQuiet: boolean }>([
    { stage: 'Someday', isQuiet: true },
    { stage: 'Paused', isQuiet: true },
    { stage: 'Done', isQuiet: true },
    { stage: 'Archived', isQuiet: true },
    { stage: 'Inbox', isQuiet: false },
    { stage: 'Active', isQuiet: false },
    { stage: 'Polish', isQuiet: false },
    { stage: 'Waiting', isQuiet: false },
    { stage: 'Maintenance', isQuiet: false },
  ])(
    'a red build in the stage $stage: quiet is $isQuiet',
    ({ stage, isQuiet }) => {
      // Arrange
      const red = buildRepository({ id: 1, stage })
      const silent = buildRepository({ id: 2, stage, name: 'silent' })
      const facts = buildVigilFacts({
        checks: { ci: 'failing', failingChecks: ['lint'] },
      })

      // Act
      const result = buildVigilLanes([red, silent], { 1: facts })

      // Assert
      expect(result.quiet).toHaveLength(isQuiet ? 2 : 0)
      expect(result.unansweredCount).toBe(isQuiet ? 0 : 1)
    },
  )

  // Value: protects=a missing answer is never read as "nothing to triage", and another answer still puts the repository in its lane; fails_when=a failed query empties the lanes into quiet; why_new=new page; seam=none; no_claim=how the page says it
  test.each<{ part: keyof VigilFacts; lanes: object; unansweredCount: number }>(
    [
      { part: 'checks', lanes: { waiting: ['visited'] }, unansweredCount: 1 },
      { part: 'openWork', lanes: {}, unansweredCount: 2 },
      { part: 'commits', lanes: { waiting: ['visited'] }, unansweredCount: 1 },
    ],
  )(
    'without the answer about $part nothing is called quiet',
    ({ part, lanes, unansweredCount }) => {
      // Arrange: one is fine, somebody waits in the other
      const repositories = [
        buildRepository({ id: 1, name: 'fine' }),
        buildRepository({ id: 2, name: 'visited' }),
      ]
      const factsById = {
        1: { ...buildVigilFacts(), [part]: { status: 'unavailable' } },
        2: {
          ...buildVigilFacts({ openWork: { outsidePullRequestCount: 1 } }),
          [part]: { status: 'unavailable' },
        },
      }

      // Act
      const result = buildVigilLanes(repositories, factsById)

      // Assert
      expect(listLanes(repositories, factsById)).toEqual(lanes)
      expect(result.quiet).toEqual([])
      expect(result.unansweredCount).toBe(unansweredCount)
    },
  )

  // Value: protects=an empty lane says "Every build is green" only when GitHub said so for every repository; fails_when=a failed query leaves the good news standing; why_new=the issue does not name the case; seam=none; no_claim=the words of the page
  test('only the lanes that were read from the missing answer are uncertain', () => {
    const { lanes } = buildVigilLanes([buildRepository({ id: 1 })], {
      1: { ...buildVigilFacts(), commits: { status: 'unavailable' } },
    })
    expect(
      lanes.filter(({ isCertain }) => !isCertain).map(({ id }) => id),
    ).toEqual(['ci-blind', 'looks-maintained'])
  })

  // Value: protects=the quiet list can be searched by eye; fails_when=it keeps the order of GitHub; why_new=new list; seam=none; no_claim=none beyond protects
  test('lists the quiet repositories by name', () => {
    const repositories = [
      buildRepository({ id: 1, name: 'zebra' }),
      buildRepository({ id: 2, name: 'Ant' }),
      buildRepository({ id: 3, owner: 'acme', name: 'middle' }),
    ]
    const facts = buildVigilFacts()
    expect(
      buildVigilLanes(repositories, { 1: facts, 2: facts, 3: facts }).quiet.map(
        ({ fullName }) => fullName,
      ),
    ).toEqual(['acme/middle', 'laststance/Ant', 'laststance/zebra'])
  })
})

// Value: protects=forks and repositories archived on GitHub are on no list; fails_when=either gets onto the page; why_new=new page; seam=none; no_claim=none beyond protects
test.each([
  { isFork: false, isArchivedOnGitHub: false, isShown: true },
  { isFork: true, isArchivedOnGitHub: false, isShown: false },
  { isFork: false, isArchivedOnGitHub: true, isShown: false },
])(
  'a fork ($isFork) or an archived repository ($isArchivedOnGitHub) is on the page: $isShown',
  ({ isShown, ...repository }) => {
    expect(isOnVigil(repository)).toBe(isShown)
  },
)

// Value: protects=somebody who cannot see the band hears the same; fails_when=equal weeks are not merged or a state has no word; why_new=new band; seam=none; no_claim=none beyond protects
test('the band is said in one sentence, the oldest week first', () => {
  expect(
    describeWeeks([
      'unread',
      'unread',
      'active',
      'none',
      'none',
      'active',
      'active',
      'bot',
      'bot',
      'bot',
      'bot',
      'none',
      'none',
    ]),
  ).toBe(
    '13 weeks, oldest first: 2 not read, 1 active, 2 without work, 2 active, 4 bots only, 2 without work',
  )
})
