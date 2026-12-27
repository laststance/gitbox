/**
 * Unit Tests: the changes a page shows over the data it was sent with
 *
 * @see src/lib/redux/slices/portfolioSlice.ts
 */

import { describe, expect, test } from 'vitest'

import {
  collectChanges,
  type PortfolioSave,
} from '@/lib/redux/slices/portfolioSlice'

/** When the server began to read the page's data. */
const LOADED_AT = 1000

const save = (
  change: PortfolioSave['change'],
  savedAt: number | null,
  repositoryIds = [1],
): PortfolioSave => ({
  saveId: JSON.stringify([change, savedAt]),
  repositoryIds,
  change,
  savedAt,
})

describe('collectChanges', () => {
  test('shows a change on its way, and one stored after the data was read', () => {
    // Act
    const changes = collectChanges(
      [
        save({ stage: 'Active' }, 1000),
        save({ priority: 'High' }, null),
        save({ stage: 'Done' }, null, [2, 3]),
      ],
      LOADED_AT,
    )

    // Assert
    expect([...changes]).toEqual([
      [1, { stage: 'Active', priority: 'High' }],
      [2, { stage: 'Done' }],
      [3, { stage: 'Done' }],
    ])
  })

  test('a later change of the same field covers the earlier one', () => {
    expect(
      collectChanges(
        [save({ stage: 'Active' }, null), save({ stage: 'Paused' }, null)],
        LOADED_AT,
      ).get(1),
    ).toEqual({ stage: 'Paused' })
  })

  test('leaves out what the data holds already', () => {
    expect(
      collectChanges([save({ stage: 'Active' }, 999)], LOADED_AT).size,
    ).toBe(0)
  })

  test('a save nobody could confirm does not come back over the stored one that followed it', () => {
    // Act: Active had no answer, Paused was stored, then the page was read
    const changes = collectChanges(
      [
        save({ stage: 'Active' }, null),
        save({ stage: 'Paused' }, 999),
        save({ priority: 'Low' }, null),
      ],
      LOADED_AT,
    )

    // Assert
    expect(changes.get(1)).toEqual({ priority: 'Low' })
  })

  test('a note on its way stays on the page when a stage that was made later is stored', () => {
    // Act: notes are not sent in the queue of the stages, nor in that of
    // another repository
    const changes = collectChanges(
      [
        save({ note: 'Renew the domain', links: [] }, null),
        save({ note: 'Ship it', links: [] }, 999, [2]),
        save({ stage: 'Paused' }, 999),
      ],
      LOADED_AT,
    )

    // Assert
    expect([...changes]).toEqual([[1, { note: 'Renew the domain', links: [] }]])
  })

  test('a note nobody could confirm does not come back over the one that followed it', () => {
    expect(
      collectChanges(
        [
          save({ note: 'First', links: [] }, null),
          save({ note: 'Second', links: [] }, 999),
        ],
        LOADED_AT,
      ).size,
    ).toBe(0)
  })

  test('a v1 plan marked done stays on the page when a stage that was made later is stored', () => {
    // Arrange
    const v1Plan = {
      definition: 'Runs a script.',
      steps: [],
      proofUrl: 'https://github.com/laststance/nsx/actions/runs/1',
      releaseUrl: null,
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T09:00:00+00:00',
    }

    // Act: the plan is on its way, the stage was read with the page
    const changes = collectChanges(
      [save({ v1Plan }, null), save({ stage: 'Active' }, 999)],
      LOADED_AT,
    )

    // Assert
    expect([...changes]).toEqual([[1, { v1Plan }]])
  })
})
