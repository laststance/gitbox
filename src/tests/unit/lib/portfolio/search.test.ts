/**
 * Unit Tests: search and sort over repositories
 *
 * @see src/lib/portfolio/search.ts
 */

import { describe, expect, test } from 'vitest'

import { searchRepositories, sortRepositories } from '@/lib/portfolio/search'
import { buildRepository } from '@/tests/unit/portfolio-repository'

const nsx = buildRepository({
  id: 1,
  name: 'nsx',
  topics: ['cli', 'monorepo'],
  stage: 'Active',
  nextAction: 'Publish the guide',
  cards: [
    {
      id: 'card-1',
      boardId: 'board-1',
      boardName: 'Side projects',
      owner: 'laststance',
      name: 'nsx',
    },
    {
      id: 'card-2',
      boardId: 'board-2',
      boardName: 'This Week',
      owner: 'laststance',
      name: 'nsx',
    },
  ],
})
const dotfiles = buildRepository({
  id: 2,
  owner: 'ryota-murakami',
  name: 'dotfiles',
  description: null,
  language: null,
})

describe('the search', () => {
  test.each([
    ['owner', 'LASTSTANCE'],
    ['name', 'nsx'],
    ['description', 'workspace'],
    ['language', 'typescript'],
    ['topic', 'monorepo'],
    ['stage', 'active'],
    ['next action', 'guide'],
    ['board name', 'side projects'],
    ['second board name', 'this week'],
  ])('finds a repository by its %s', (_field, searchText) => {
    expect(searchRepositories([nsx, dotfiles], searchText)).toEqual([nsx])
  })

  test('every word has to match, in whichever field', () => {
    expect(searchRepositories([nsx, dotfiles], ' cli   guide ')).toEqual([nsx])
    expect(searchRepositories([nsx, dotfiles], 'cli dotfiles')).toEqual([])
  })

  test('an empty search lists everything', () => {
    expect(searchRepositories([nsx, dotfiles], '  ')).toEqual([nsx, dotfiles])
  })
})

describe('the sort orders', () => {
  const pushedToday = buildRepository({
    id: 1,
    name: 'zeta',
    priority: 'Low',
    lastPush: { at: '2026-12-27T09:00:00Z', hoursAgo: 3 },
  })
  const pushedLastYear = buildRepository({
    id: 2,
    name: 'alpha',
    priority: 'High',
    lastPush: { at: '2025-12-01T09:00:00Z', hoursAgo: 391 * 24 },
  })
  const neverPushed = buildRepository({ id: 3, name: 'mid', lastPush: null })
  const repositories = [neverPushed, pushedLastYear, pushedToday]
  const namesBy = (sortId: Parameters<typeof sortRepositories>[1]): string[] =>
    sortRepositories(repositories, sortId).map(({ name }) => name)

  test('Recently pushed and Oldest push are opposite, and one without a push is last in both', () => {
    expect(namesBy('recently-pushed')).toEqual(['zeta', 'alpha', 'mid'])
    expect(namesBy('oldest-push')).toEqual(['alpha', 'zeta', 'mid'])
  })

  test('Priority goes from High to Low, Name by the alphabet', () => {
    expect(namesBy('priority')).toEqual(['alpha', 'mid', 'zeta'])
    expect(namesBy('name')).toEqual(['alpha', 'mid', 'zeta'])
  })

  test('Needs attention puts more signals first and what was set aside last', () => {
    // Arrange
    const busy = buildRepository({
      id: 1,
      name: 'busy',
      openWork: { status: 'known', issues: 4, pullRequests: 1 },
    })
    const withIssue = buildRepository({
      id: 2,
      name: 'with-issue',
      openWork: { status: 'known', issues: 9, pullRequests: 0 },
    })
    const archived = buildRepository({
      id: 3,
      name: 'set-aside',
      stage: 'Archived',
      openWork: { status: 'known', issues: 9, pullRequests: 9 },
    })

    // Act
    const sorted = sortRepositories(
      [archived, withIssue, busy],
      'needs-attention',
    )

    // Assert
    expect(sorted.map(({ name }) => name)).toEqual([
      'busy',
      'with-issue',
      'set-aside',
    ])
  })

  test('the list it was given keeps its order', () => {
    namesBy('name')
    expect(repositories).toEqual([neverPushed, pushedLastYear, pushedToday])
  })
})
