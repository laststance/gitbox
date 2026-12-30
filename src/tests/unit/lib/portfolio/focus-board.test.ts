/**
 * Unit Tests: the rules of Focus Board
 *
 * @see src/lib/portfolio/focus-board.ts
 */

import { describe, expect, test } from 'vitest'

import {
  isOnFocusBoard,
  readFocusColumn,
  readNextStep,
  readStageAfterDrop,
} from '@/lib/portfolio/focus-board'
import { stages } from '@/lib/portfolio/model'

const CARD = {
  id: 'card-1',
  boardId: 'board-1',
  boardName: 'Laststance',
  owner: 'laststance',
  name: 'nsx',
}

describe('which repositories are on Focus Board', () => {
  test('one on no board is there as soon as it has a stage', () => {
    expect(isOnFocusBoard({ stage: 'Active', cards: [] })).toBe(true)
    expect(isOnFocusBoard({ stage: 'Archived', cards: [] })).toBe(true)
  })

  test('one on no board that is still in Inbox is not', () => {
    expect(isOnFocusBoard({ stage: 'Inbox', cards: [] })).toBe(false)
  })

  test('one with a card is there without a stage too', () => {
    expect(isOnFocusBoard({ stage: 'Inbox', cards: [CARD] })).toBe(true)
  })
})

describe('the columns of Focus Board', () => {
  test('each stage stands in one column, and Archived in none', () => {
    expect(
      Object.fromEntries(
        stages.map((stage) => [stage, readFocusColumn(stage)]),
      ),
    ).toEqual({
      Inbox: 'Later',
      Active: 'Now',
      Polish: 'Now',
      Waiting: 'Waiting',
      Someday: 'Later',
      Paused: 'Later',
      Maintenance: 'Later',
      Done: 'Shipped',
      Archived: null,
    })
  })

  test('a drop into another column gives the stage of that column', () => {
    expect(readStageAfterDrop('Inbox', 'Now')).toBe('Active')
    expect(readStageAfterDrop('Active', 'Waiting')).toBe('Waiting')
    expect(readStageAfterDrop('Polish', 'Later')).toBe('Someday')
    expect(readStageAfterDrop('Paused', 'Shipped')).toBe('Done')
  })

  test('a drop into the column a card stands in keeps its stage', () => {
    expect(readStageAfterDrop('Polish', 'Now')).toBeNull()
    expect(readStageAfterDrop('Maintenance', 'Later')).toBeNull()
  })
})

describe('the button for the next step', () => {
  test('leads through Active, Polish, Done and back to Active', () => {
    expect(readNextStep('Someday')).toEqual({ label: 'Start', stage: 'Active' })
    expect(readNextStep('Active')).toEqual({ label: 'Polish', stage: 'Polish' })
    expect(readNextStep('Polish')).toEqual({ label: 'Ship', stage: 'Done' })
    expect(readNextStep('Done')).toEqual({ label: 'Reopen', stage: 'Active' })
  })

  test('starts a repository that waits', () => {
    expect(readNextStep('Waiting')).toEqual({ label: 'Start', stage: 'Active' })
  })
})
