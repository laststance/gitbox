/**
 * Unit Tests: summarizeBoards()
 *
 * What the list of boards says about a board nobody has opened yet.
 *
 * @see src/components/Boards/summarize-boards.ts
 */

import { describe, expect, test } from 'vitest'

import {
  summarizeBoards,
  type SummarizedCard,
  type SummarizedColumn,
} from '@/components/Boards/summarize-boards'

/** A column of the board "work", changed long ago. */
function makeColumn(overrides: Partial<SummarizedColumn>): SummarizedColumn {
  return {
    id: 'todo',
    board_id: 'work',
    name: 'Todo',
    color: '#4682b4',
    grid_row: 0,
    grid_col: 0,
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

/** A card in the column "todo" of the board "work". */
function makeCard(overrides: Partial<SummarizedCard>): SummarizedCard {
  return {
    board_id: 'work',
    status_id: 'todo',
    github_repo_id: 7,
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
    ...overrides,
  }
}

describe('summarizeBoards()', () => {
  test('names no column for a board with one column, which shows its cards without it', () => {
    // Arrange
    const columns = [makeColumn({ name: 'Repositories' })]
    const cards = [makeCard({}), makeCard({})]

    // Act
    const { work } = summarizeBoards(columns, cards)

    // Assert
    expect(work?.cardCount).toBe(2)
    expect(work?.columns).toEqual([])
  })

  test('counts the cards of each column, in the order of the board, and leaves empty columns out', () => {
    // Arrange: the second row of a board comes after the whole first row
    const columns = [
      makeColumn({ id: 'done', name: 'Done', color: null, grid_row: 1 }),
      makeColumn({ id: 'empty', name: 'Empty', grid_col: 2 }),
      makeColumn({ id: 'doing', name: 'Doing', grid_col: 1 }),
      makeColumn({}),
    ]
    const cards = [
      makeCard({ status_id: 'done' }),
      makeCard({}),
      makeCard({}),
      makeCard({ status_id: 'doing' }),
    ]

    // Act
    const { work } = summarizeBoards(columns, cards)

    // Assert
    expect(work?.cardCount).toBe(4)
    expect(work?.columns).toEqual([
      { id: 'todo', name: 'Todo', color: '#4682b4', cardCount: 2 },
      { id: 'doing', name: 'Doing', color: '#4682b4', cardCount: 1 },
      { id: 'done', name: 'Done', color: null, cardCount: 1 },
    ])
  })

  test('keeps the boards apart', () => {
    // Arrange
    const columns = [
      makeColumn({}),
      makeColumn({ id: 'ideas', board_id: 'home', name: 'Ideas' }),
    ]
    const cards = [makeCard({}), makeCard({})]

    // Act
    const summaries = summarizeBoards(columns, cards)

    // Assert
    expect(summaries.work?.cardCount).toBe(2)
    expect(summaries.home).toEqual({
      cardCount: 0,
      columns: [],
      updatedAt: '2026-01-01T00:00:00Z',
    })
  })

  test('takes the latest change of a card or a column as the last change of the board', () => {
    // Act
    const { work } = summarizeBoards(
      [makeColumn({ updated_at: '2026-03-01T00:00:00Z' })],
      [
        makeCard({ updated_at: '2026-04-01T00:00:00Z' }),
        makeCard({ updated_at: '2026-02-15T00:00:00Z' }),
      ],
    )

    // Assert
    expect(work?.updatedAt).toBe('2026-04-01T00:00:00Z')
  })

  // Value: protects=a board nobody touched does not read "Updated" today; fails_when=the note the app makes on a card it could not confirm counts as a change; why_new=the app writes such cards on its own when the picker opens; seam=none; no_claim=a move of such a card, which is not seen either
  test('counts a card without a confirmed GitHub id by the day it was added', () => {
    // Act
    const { work } = summarizeBoards(
      [makeColumn({})],
      [
        makeCard({
          github_repo_id: null,
          created_at: '2026-02-01T00:00:00Z',
          updated_at: '2026-12-23T00:00:00Z',
        }),
      ],
    )

    // Assert
    expect(work?.updatedAt).toBe('2026-02-01T00:00:00Z')
  })
})
