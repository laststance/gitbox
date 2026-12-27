/**
 * Unit Tests: the health of a repository
 *
 * What a user reads about a repository: its state in one word, the reasons,
 * and how long ago the last push was. A count nobody knows is never a 0.
 *
 * @see src/lib/portfolio/health.ts
 */

import { describe, expect, test } from 'vitest'

import {
  describeLastHumanCommit,
  describeLastPush,
  isPushWithoutHuman,
  listSignals,
  needsAttention,
  readHealth,
} from '@/lib/portfolio/health'
import {
  stages,
  type DefaultBranch,
  type LastHumanCommit,
} from '@/lib/portfolio/model'
import { buildRepository } from '@/tests/unit/portfolio-repository'

/** A default branch a person committed to yesterday. */
const withCi = (
  ci: Extract<DefaultBranch, { status: 'known' }>['ci'],
): DefaultBranch => ({
  status: 'known',
  ci,
  lastHumanCommit: {
    status: 'found',
    at: '2026-12-26T12:00:00Z',
    hoursAgo: 24,
  },
})

const PUSHED_89_DAYS_AGO = { at: '2026-09-29T12:00:00Z', hoursAgo: 89 * 24 }
const PUSHED_90_DAYS_AGO = { at: '2026-09-28T12:00:00Z', hoursAgo: 90 * 24 }

describe('the state of a repository', () => {
  test('is Clear when it was pushed to lately and nothing is open', () => {
    expect(readHealth(buildRepository())).toBe('Clear')
  })

  test('is Review when an issue or a pull request is open', () => {
    // Arrange
    const withIssue = buildRepository({
      openWork: { status: 'known', issues: 1, pullRequests: 0 },
    })
    const withPullRequests = buildRepository({
      openWork: { status: 'known', issues: 0, pullRequests: 2 },
    })

    // Assert
    expect(readHealth(withIssue)).toBe('Review')
    expect(listSignals(withIssue)).toEqual(['1 open issue'])
    expect(readHealth(withPullRequests)).toBe('Review')
    expect(listSignals(withPullRequests)).toEqual(['2 open pull requests'])
  })

  test('is Sleeping from 90 days without a push on, and when GitHub archived it', () => {
    expect(readHealth(buildRepository({ lastPush: PUSHED_89_DAYS_AGO }))).toBe(
      'Clear',
    )
    expect(readHealth(buildRepository({ lastPush: PUSHED_90_DAYS_AGO }))).toBe(
      'Sleeping',
    )
    expect(readHealth(buildRepository({ lastPush: null }))).toBe('Sleeping')
    expect(readHealth(buildRepository({ isArchivedOnGitHub: true }))).toBe(
      'Sleeping',
    )
  })

  test('names an archived repository also when somebody pushed yesterday', () => {
    expect(listSignals(buildRepository({ isArchivedOnGitHub: true }))).toEqual([
      'Archived on GitHub',
    ])
  })

  test.each(['loading', 'unavailable'] as const)(
    'is Unknown, not Clear, while the counts are %s',
    (status) => {
      // Arrange
      const repository = buildRepository({ openWork: { status } })

      // Assert
      expect(readHealth(repository)).toBe('Unknown')
      expect(listSignals(repository)).toEqual([])
    },
  )

  test('is Review when CI fails, and only then: pending, passing and no CI ask for nothing', () => {
    // Arrange
    const failing = buildRepository({ defaultBranch: withCi('failing') })

    // Assert
    expect(listSignals(failing)).toEqual(['CI failing'])
    expect(readHealth(failing)).toBe('Review')
    for (const ci of ['pending', 'passing', 'none'] as const) {
      const repository = buildRepository({ defaultBranch: withCi(ci) })
      expect(listSignals(repository), ci).toEqual([])
      expect(readHealth(repository), ci).toBe('Clear')
    }
  })

  test('stays Sleeping when CI fails after 90 days without a push, and names both', () => {
    // Arrange
    const repository = buildRepository({
      lastPush: PUSHED_90_DAYS_AGO,
      defaultBranch: withCi('failing'),
    })

    // Assert
    expect(readHealth(repository)).toBe('Sleeping')
    expect(listSignals(repository)).toEqual([
      'No push in 90 days',
      'CI failing',
    ])
  })

  test.each<[string, DefaultBranch]>([
    ['is on its way', { status: 'loading' }],
    ['has no answer', { status: 'unavailable' }],
    ['may not be read', withCi('unavailable')],
  ])('is Unknown, not Clear, while CI %s', (_reason, defaultBranch) => {
    // Arrange
    const repository = buildRepository({ defaultBranch })

    // Assert
    expect(readHealth(repository)).toBe('Unknown')
    expect(listSignals(repository)).toEqual([])
  })

  test('is Review for a repository in work without a next action', () => {
    // Arrange
    const active = buildRepository({ stage: 'Active' })
    const planned = buildRepository({
      stage: 'Active',
      nextAction: 'Publish the guide',
    })

    // Assert
    expect(listSignals(active)).toEqual(['No next action'])
    expect(readHealth(active)).toBe('Review')
    expect(readHealth(planned)).toBe('Clear')
  })
})

describe('what needs attention', () => {
  test('leaves out the stages that set a repository aside, whatever is open', () => {
    // Act
    const stagesListed = stages.filter((stage) =>
      needsAttention(buildRepository({ stage, lastPush: PUSHED_90_DAYS_AGO })),
    )

    // Assert
    expect(stagesListed).toEqual([
      'Inbox',
      'Active',
      'Polish',
      'Waiting',
      'Maintenance',
    ])
  })

  test('leaves out a repository without a stage when nothing is open', () => {
    expect(needsAttention(buildRepository({ stage: 'Inbox' }))).toBe(false)
  })

  test('lists a repository for its failing CI alone, unless it was set aside', () => {
    // Arrange
    const failing = { defaultBranch: withCi('failing') }

    // Assert
    expect(needsAttention(buildRepository(failing))).toBe(true)
    expect(needsAttention(buildRepository({ ...failing, stage: 'Done' }))).toBe(
      false,
    )
  })
})

describe('the age of the last push', () => {
  test.each([
    [0, 'Pushed <1h ago'],
    [1, 'Pushed 1h ago'],
    [23, 'Pushed 23h ago'],
    [24, 'Pushed 1d ago'],
    [59 * 24, 'Pushed 59d ago'],
    [60 * 24, 'Pushed 2mo ago'],
    [364 * 24, 'Pushed 12mo ago'],
    [365 * 24, 'Pushed 1y ago'],
    [800 * 24, 'Pushed 2y ago'],
  ])('%i hours ago reads "%s"', (hoursAgo, text) => {
    expect(describeLastPush({ at: '2026-01-01T00:00:00Z', hoursAgo })).toBe(
      text,
    )
  })

  test('a repository nobody pushed to says so', () => {
    expect(describeLastPush(null)).toBe('Never pushed')
  })
})

describe('the last human commit', () => {
  test.each<[LastHumanCommit, string]>([
    [
      { status: 'found', at: '2026-12-27T12:00:00Z', hoursAgo: 0 },
      'Human commit <1h ago',
    ],
    [
      { status: 'found', at: '2026-05-01T12:00:00Z', hoursAgo: 240 * 24 },
      'Human commit 8mo ago',
    ],
    [{ status: 'not-found' }, 'No human commit in the last 10'],
    [{ status: 'no-commits' }, 'No commits'],
    [{ status: 'unavailable' }, 'Human commit unavailable'],
  ])('%o reads "%s"', (lastHumanCommit, text) => {
    expect(describeLastHumanCommit(lastHumanCommit)).toBe(text)
  })

  test.each<[string, LastHumanCommit, boolean]>([
    [
      '23 hours older',
      { status: 'found', at: '2026-12-26T11:00:00Z', hoursAgo: 25 },
      false,
    ],
    [
      'a day older',
      { status: 'found', at: '2026-12-26T10:00:00Z', hoursAgo: 26 },
      true,
    ],
    [
      '8 months older',
      { status: 'found', at: '2026-05-01T12:00:00Z', hoursAgo: 240 * 24 },
      true,
    ],
    ['not among the last 10', { status: 'not-found' }, true],
    ['missing with every other commit', { status: 'no-commits' }, false],
    ['unknown', { status: 'unavailable' }, false],
  ])(
    'is set against a push of 2 hours ago when it is %s: %o, %s',
    (_age, lastHumanCommit, isShown) => {
      expect(
        isPushWithoutHuman({
          lastPush: { at: '2026-12-27T10:00:00Z', hoursAgo: 2 },
          defaultBranch: { status: 'known', ci: 'none', lastHumanCommit },
        }),
      ).toBe(isShown)
    },
  )

  test('is not set against the push of itself, when the page was sent again and the two ages are of different days', () => {
    expect(
      isPushWithoutHuman({
        lastPush: { at: '2026-12-25T10:00:00Z', hoursAgo: 2 },
        defaultBranch: {
          status: 'known',
          ci: 'none',
          lastHumanCommit: {
            status: 'found',
            at: '2026-12-25T10:00:00Z',
            hoursAgo: 50,
          },
        },
      }),
    ).toBe(false)
  })

  test('is not set against a push of the same age in words: 4mo ago and 4mo ago', () => {
    expect(
      isPushWithoutHuman({
        lastPush: { at: '2026-08-29T12:00:00Z', hoursAgo: 120 * 24 },
        defaultBranch: {
          status: 'known',
          ci: 'none',
          lastHumanCommit: {
            status: 'found',
            at: '2026-08-24T12:00:00Z',
            hoursAgo: 125 * 24,
          },
        },
      }),
    ).toBe(false)
  })

  test.each(['loading', 'unavailable'] as const)(
    'is not set against the push while GitHub has not said: %s',
    (status) => {
      expect(
        isPushWithoutHuman(buildRepository({ defaultBranch: { status } })),
      ).toBe(false)
    },
  )
})
