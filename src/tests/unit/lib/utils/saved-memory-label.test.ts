/**
 * Unit Tests: formatSavedMemoryLabel
 *
 * The Add Repositories picker names what a repository on no board brings back
 * when it is added again (issue #216): "Saved: note, 3 links, comment".
 *
 * @see src/lib/utils/saved-memory-label.ts
 */

import { describe, expect, test } from 'vitest'

import {
  formatSavedMemoryLabel,
  indexSavedMemoryLabels,
} from '@/lib/utils/saved-memory-label'

describe('formatSavedMemoryLabel', () => {
  // Value: protects=the picker names exactly the saved parts, in the order of the Note dialog, with "link" in the singular for one; fails_when=an empty part is named ("0 links"), the order changes, or "1 links" is shown; why_new=new label; seam=none; no_claim=which rows count as saved (saved-repository-memories.test.ts)
  test.each([
    {
      saved: 'a note, three links and a comment',
      memory: { hasNote: true, linkCount: 3, hasComment: true },
      expected: 'Saved: note, 3 links, comment',
    },
    {
      saved: 'one link only',
      memory: { hasNote: false, linkCount: 1, hasComment: false },
      expected: 'Saved: 1 link',
    },
    {
      saved: 'a note only',
      memory: { hasNote: true, linkCount: 0, hasComment: false },
      expected: 'Saved: note',
    },
    {
      saved: 'a comment and two links',
      memory: { hasNote: false, linkCount: 2, hasComment: true },
      expected: 'Saved: 2 links, comment',
    },
  ])('names $saved as "$expected"', ({ memory, expected }) => {
    // Arrange
    const savedMemory = { identifier: 'laststance/nsx', ...memory }

    // Act
    const label = formatSavedMemoryLabel(savedMemory)

    // Assert
    expect(label).toBe(expected)
  })
})

describe('indexSavedMemoryLabels', () => {
  // Value: protects=the picker says what comes back for the repository itself, also when it was renamed on GitHub, and nothing for another one that has the old name now; fails_when=the mark is looked up by name first or only; why_new=issue #480; seam=none; no_claim=that an add brings the memory back (memory-follows-card.spec.ts)
  test('finds what is saved by the id of the repository, and by name only without one', () => {
    // Arrange
    const saved = { hasNote: true, linkCount: 0, hasComment: false }
    const findLabel = indexSavedMemoryLabels([
      { identifier: 'laststance/old-name', githubRepoId: 7, ...saved },
      { identifier: 'laststance/nsx', ...saved, linkCount: 2 },
    ])

    // Act and assert: renamed, and the one that took its name
    expect(findLabel({ id: 7, full_name: 'laststance/new-name' })).toBe(
      'Saved: note',
    )
    expect(
      findLabel({ id: 9, full_name: 'laststance/old-name' }),
    ).toBeUndefined()

    // Act and assert: a memory from before the ids
    expect(findLabel({ id: 8, full_name: 'Laststance/NSX' })).toBe(
      'Saved: note, 2 links',
    )
  })
})
