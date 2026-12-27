/**
 * Unit Tests: which card display settings a save of Board Settings sends
 *
 * Only what differs from the settings the board shows. A setting that is sent
 * although nobody touched it puts back what another tab changed (issue #371).
 *
 * @see src/lib/types/board-settings.ts
 */

import { describe, expect, test } from 'vitest'

import {
  type CardDisplaySettings,
  findCardDisplayChanges,
} from '@/lib/types/board-settings'

const SAVED: CardDisplaySettings = {
  showGitHubDescription: true,
  showComment: true,
  commentText: { fontSize: 'sm', fontWeight: 'normal' },
}

describe('findCardDisplayChanges', () => {
  test.each([
    {
      what: 'the description',
      chosen: { ...SAVED, showGitHubDescription: false },
      changes: { showGitHubDescription: false },
    },
    {
      what: 'the comment',
      chosen: { ...SAVED, showComment: false },
      changes: { showComment: false },
    },
    {
      what: 'the font size',
      chosen: {
        ...SAVED,
        commentText: { fontSize: 'lg', fontWeight: 'normal' },
      },
      changes: { commentText: { fontSize: 'lg' } },
    },
    {
      what: 'the font weight',
      chosen: {
        ...SAVED,
        commentText: { fontSize: 'sm', fontWeight: 'semibold' },
      },
      changes: { commentText: { fontWeight: 'semibold' } },
    },
  ] satisfies {
    what: string
    chosen: CardDisplaySettings
    changes: unknown
  }[])('names $what alone when it was changed', ({ chosen, changes }) => {
    // Act & Assert
    expect(findCardDisplayChanges(SAVED, chosen)).toEqual(changes)
  })

  test('names every setting that was changed', () => {
    // Act
    const changes = findCardDisplayChanges(SAVED, {
      showGitHubDescription: false,
      showComment: false,
      commentText: { fontSize: 'base', fontWeight: 'medium' },
    })

    // Assert
    expect(changes).toEqual({
      showGitHubDescription: false,
      showComment: false,
      commentText: { fontSize: 'base', fontWeight: 'medium' },
    })
  })

  test('names nothing when the settings are alike, also as another object', () => {
    // Act & Assert
    expect(
      findCardDisplayChanges(SAVED, {
        showGitHubDescription: true,
        showComment: true,
        commentText: { fontSize: 'sm', fontWeight: 'normal' },
      }),
    ).toBeNull()
  })
})
