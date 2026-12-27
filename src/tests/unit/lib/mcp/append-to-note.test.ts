/**
 * Unit Tests: putting an agent's text at the end of a note
 *
 * @see src/lib/mcp/append-to-note.ts
 */

import { describe, expect, test } from 'vitest'

import { appendToNote } from '@/lib/mcp/append-to-note'

describe('appendToNote', () => {
  test('adds one paragraph for each line and leaves the formatted note as it is', () => {
    // Arrange: as the editor stores a heading with a bold word
    const note = JSON.stringify([
      { type: 'h2', id: 'a1', children: [{ text: 'State' }] },
      {
        type: 'p',
        id: 'a2',
        children: [{ text: 'It ' }, { text: 'works', bold: true }],
      },
    ])

    // Act
    const next = appendToNote(note, 'Start with the import.\n\nThen the docs.')

    // Assert
    expect(next).toEqual([
      { type: 'h2', id: 'a1', children: [{ text: 'State' }] },
      {
        type: 'p',
        id: 'a2',
        children: [{ text: 'It ' }, { text: 'works', bold: true }],
      },
      { type: 'p', children: [{ text: 'Start with the import.' }] },
      { type: 'p', children: [{ text: '' }] },
      { type: 'p', children: [{ text: 'Then the docs.' }] },
    ])
  })

  test('keeps a note from before the editor, line by line', () => {
    expect(appendToNote('First line\nSecond line', 'Third line')).toEqual([
      { type: 'p', children: [{ text: 'First line' }] },
      { type: 'p', children: [{ text: 'Second line' }] },
      { type: 'p', children: [{ text: 'Third line' }] },
    ])
  })

  test.each([
    { what: 'nothing is saved', note: null },
    {
      what: 'the editor stored an empty note',
      note: '[{"type":"p","id":"a1","children":[{"text":""}]}]',
    },
  ])('starts without an empty line when $what', ({ note }) => {
    expect(appendToNote(note, 'v1 is live.')).toEqual([
      { type: 'p', children: [{ text: 'v1 is live.' }] },
    ])
  })

  test('adds nothing when the note ends with the same lines, whatever their formatting', () => {
    // Arrange: the answer to the first call got lost, and the user made a
    // word bold meanwhile
    const note = JSON.stringify([
      { type: 'p', children: [{ text: 'Before' }] },
      {
        type: 'p',
        children: [{ text: 'v1 is ' }, { text: 'live', bold: true }],
      },
      { type: 'p', children: [{ text: 'Next: the import' }] },
    ])

    // Assert
    expect(appendToNote(note, 'v1 is live\nNext: the import')).toBeNull()
  })

  test.each([
    { what: 'a rule', block: { type: 'hr', children: [{ text: '' }] } },
    {
      what: 'a code block that ends with the same letters',
      block: {
        type: 'code_block',
        children: [
          { type: 'code_line', children: [{ text: 'v1 is ' }] },
          { type: 'code_line', children: [{ text: 'live' }] },
        ],
      },
    },
  ])('keeps $what and adds the text after it', ({ block }) => {
    expect(appendToNote(JSON.stringify([block]), 'v1 is live')).toEqual([
      block,
      { type: 'p', children: [{ text: 'v1 is live' }] },
    ])
  })

  test('adds a line again when other text follows its first one', () => {
    const note = JSON.stringify([
      { type: 'p', children: [{ text: 'Checked' }] },
      { type: 'p', children: [{ text: 'Then changed' }] },
    ])
    expect(appendToNote(note, 'Checked')).toHaveLength(3)
  })
})
