/**
 * Unit Tests: the views of Project Cockpit
 *
 * @see src/lib/portfolio/cockpit-views.ts
 */

import { describe, expect, test } from 'vitest'

import { isInCockpitView } from '@/lib/portfolio/cockpit-views'
import type { Stage } from '@/lib/portfolio/model'
import { buildRepository } from '@/tests/unit/portfolio-repository'

describe('the views of Project Cockpit', () => {
  test.each<[Stage, boolean]>([
    ['Active', true],
    ['Polish', true],
    ['Waiting', true],
    ['Maintenance', true],
    ['Inbox', false],
    ['Someday', false],
    ['Paused', false],
    ['Done', false],
    ['Archived', false],
  ])('a repository in %s stands in Active: %s', (stage, isActive) => {
    expect(isInCockpitView(buildRepository({ stage }), 'active')).toBe(isActive)
  })

  test('Needs attention holds a repository with an open pull request, unless it was set aside', () => {
    // Arrange
    const openWork = { status: 'known', issues: 0, pullRequests: 2 } as const

    // Assert
    expect(
      isInCockpitView(
        buildRepository({ stage: 'Active', nextAction: 'Ship', openWork }),
        'needs-attention',
      ),
    ).toBe(true)
    expect(
      isInCockpitView(
        buildRepository({ stage: 'Paused', openWork }),
        'needs-attention',
      ),
    ).toBe(false)
  })

  test('All cards holds a repository that is archived', () => {
    expect(isInCockpitView(buildRepository({ stage: 'Archived' }), 'all')).toBe(
      true,
    )
  })
})
