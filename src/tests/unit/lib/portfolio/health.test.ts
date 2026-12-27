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
  describeLastPush,
  listSignals,
  needsAttention,
  readHealth,
} from '@/lib/portfolio/health'
import { stages } from '@/lib/portfolio/model'
import { buildRepository } from '@/tests/unit/portfolio-repository'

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
