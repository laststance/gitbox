/**
 * Unit Tests: views and filters of Repository Inbox
 *
 * @see src/lib/portfolio/views.ts
 */

import { describe, expect, test } from 'vitest'

import type { PortfolioRepository } from '@/lib/portfolio/model'
import {
  hasToWait,
  INBOX_VIEWS,
  isInView,
  passesFilter,
  STAGE_FILTERS,
  type InboxFilterId,
  type InboxViewId,
} from '@/lib/portfolio/views'
import { buildRepository } from '@/tests/unit/portfolio-repository'

/** The views that list a repository, in the order of the page. */
function viewsOf(overrides: Partial<PortfolioRepository>): InboxViewId[] {
  const repository = buildRepository(overrides)
  return INBOX_VIEWS.map(({ id }) => id).filter((id) =>
    isInView(repository, id),
  )
}

describe('the views', () => {
  test('a repository without a stage is in Inbox and leaves it with any other stage', () => {
    expect(viewsOf({ stage: 'Inbox' })).toContain('inbox')
    expect(viewsOf({ stage: 'Active' })).not.toContain('inbox')
    expect(viewsOf({ stage: 'Active' })).toContain('all')
  })

  test('Maintenance lists that stage alone', () => {
    expect(viewsOf({ stage: 'Maintenance' })).toContain('maintenance')
    expect(viewsOf({ stage: 'Done' })).not.toContain('maintenance')
  })

  test('a push makes a repository active for 30 days, and 90 days without one put it to sleep', () => {
    const pushedDaysAgo = (days: number): Partial<PortfolioRepository> => ({
      lastPush: { at: '2026-01-01T00:00:00Z', hoursAgo: days * 24 },
    })
    expect(viewsOf(pushedDaysAgo(29))).toContain('active-this-month')
    expect(viewsOf(pushedDaysAgo(30))).not.toContain('active-this-month')
    expect(viewsOf(pushedDaysAgo(89))).not.toContain('sleeping')
    expect(viewsOf(pushedDaysAgo(90))).toContain('sleeping')
    expect(viewsOf({ lastPush: null })).toContain('sleeping')
    expect(viewsOf({ lastPush: null })).not.toContain('active-this-month')
  })

  test('No deployment leaves out a website on GitHub, a hosting link and a production link', () => {
    expect(viewsOf({})).toContain('no-deployment')
    expect(viewsOf({ websiteUrl: 'https://nsx.dev/' })).not.toContain(
      'no-deployment',
    )
    for (const type of ['vercel', 'aws', 'production', 'deployment']) {
      expect(
        viewsOf({ links: [{ type, url: 'https://example.com/' }] }),
      ).not.toContain('no-deployment')
    }
    expect(
      viewsOf({ links: [{ type: 'sentry', url: 'https://sentry.io/' }] }),
    ).toContain('no-deployment')
  })
})

describe('the filters', () => {
  test.each<[InboxFilterId, Partial<PortfolioRepository>]>([
    ['none', {}],
    ['open-prs', { openWork: { status: 'known', issues: 0, pullRequests: 1 } }],
    [
      'open-issues',
      { openWork: { status: 'known', issues: 1, pullRequests: 0 } },
    ],
    ['forks', { isFork: true }],
    ['archived-on-github', { isArchivedOnGitHub: true }],
    ['no-description', { description: null }],
    ['no-description', { description: '' }],
    ['private', { visibility: 'private' }],
    ['private', { visibility: 'internal' }],
    ['public', { visibility: 'public' }],
    ['stage-active', { stage: 'Active' }],
    ['stage-inbox', { stage: 'Inbox' }],
  ])('%s lets %o through', (filterId, overrides) => {
    expect(passesFilter(buildRepository(overrides), filterId)).toBe(true)
  })

  test.each<[InboxFilterId, Partial<PortfolioRepository>]>([
    ['open-prs', {}],
    ['open-prs', { openWork: { status: 'unavailable' } }],
    ['open-issues', { openWork: { status: 'unavailable' } }],
    ['forks', {}],
    ['archived-on-github', { stage: 'Archived' }],
    ['no-description', {}],
    ['private', {}],
    ['public', { visibility: 'private' }],
    ['stage-active', { stage: 'Polish' }],
  ])('%s keeps %o out', (filterId, overrides) => {
    expect(passesFilter(buildRepository(overrides), filterId)).toBe(false)
  })

  test('there is one for each stage', () => {
    expect(STAGE_FILTERS.map(({ label }) => label)).toEqual([
      'Inbox',
      'Active',
      'Polish',
      'Waiting',
      'Someday',
      'Paused',
      'Maintenance',
      'Done',
      'Archived',
    ])
  })
})

test('only Needs attention, Open PRs and Open issues wait for the counts, and CI holds up Needs attention alone', () => {
  const ids = [
    ...INBOX_VIEWS.map(({ id }) => id),
    'none',
    'open-prs',
    'open-issues',
    'forks',
    'private',
    'stage-active',
    'recently-pushed',
    'name',
  ]
  const idsWaitingFor = (loading: Parameters<typeof hasToWait>[1]): string[] =>
    ids.filter((id) => hasToWait(id, loading))

  expect(idsWaitingFor({ openWork: true, defaultBranch: false })).toEqual([
    'needs-attention',
    'open-prs',
    'open-issues',
  ])
  expect(idsWaitingFor({ openWork: false, defaultBranch: true })).toEqual([
    'needs-attention',
  ])
  expect(idsWaitingFor({ openWork: false, defaultBranch: false })).toEqual([])
})
