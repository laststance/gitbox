/**
 * Unit Tests: the user's edit of a note, and what was saved since
 *
 * @see src/lib/utils/merge-note-edits.ts
 */

import { describe, expect, test } from 'vitest'

import { mergeNoteEdits } from '@/lib/utils/merge-note-edits'

const A = { type: 'docs', url: 'https://a.example.com' }
const B = { type: 'docs', url: 'https://b.example.com' }
const C = { type: 'sentry', url: 'https://c.example.com' }

/** The note as lines, or `null` when the user has to choose. */
function mergeLines(
  base: string,
  typed: string,
  saved: string,
): string[] | null {
  const { note } = mergeNoteEdits({
    base: { note: base, links: [] },
    typed: { note: typed, links: [] },
    saved: { note: saved, links: [] },
  })
  if (note === null || !note.startsWith('[')) {
    return note === null ? null : note.split('\n')
  }
  return (JSON.parse(note) as { children: { text: string }[] }[]).map(
    ({ children }) => children.map(({ text }) => text).join(''),
  )
}

describe('mergeNoteEdits', () => {
  test.each([
    {
      what: 'nobody else saved',
      base: 'one',
      typed: 'two',
      saved: 'one',
      merged: ['two'],
    },
    {
      what: 'the user left the note alone',
      base: 'one',
      typed: 'one',
      saved: 'two',
      merged: ['two'],
    },
    {
      what: 'both wrote the same',
      base: 'one',
      typed: 'two',
      saved: 'two',
      merged: ['two'],
    },
    {
      what: 'a line was added to the saved note',
      base: 'one',
      typed: 'one!',
      saved: 'one\ntwo',
      merged: ['one!', 'two'],
    },
    {
      what: 'the user deleted a line and another one was added',
      base: 'one\ntwo',
      typed: 'one',
      saved: 'one\ntwo\nthree',
      merged: ['one', 'three'],
    },
    {
      what: 'the user deleted everything and a line was added',
      base: 'one',
      typed: '',
      saved: 'one\ntwo',
      merged: ['two'],
    },
    {
      what: 'the first line of an empty note came from both',
      base: '',
      typed: 'mine',
      saved: 'theirs',
      merged: ['mine', 'theirs'],
    },
    {
      what: 'both only added to the note and began with the same line',
      base: 'one',
      typed: 'one\ntwo\nmine',
      saved: 'one\ntwo\ntheirs',
      merged: ['one', 'two', 'mine', 'theirs'],
    },
  ])('$what', ({ base, typed, saved, merged }) => {
    expect(mergeLines(base, typed, saved)).toEqual(merged)
  })

  test.each([
    {
      what: 'both rewrote the same line',
      base: 'one',
      typed: 'mine',
      saved: 'theirs',
    },
    {
      what: 'somebody else deleted a line',
      base: 'one\ntwo',
      typed: 'one\ntwo!',
      saved: 'one',
    },
    {
      what: 'the user deleted everything and the saved note was rewritten',
      base: 'one',
      typed: '',
      saved: 'theirs',
    },
    {
      what: 'both deleted a different number of lines',
      base: 'one\ntwo\nthree',
      typed: 'one',
      saved: 'one\ntwo',
    },
    {
      what: 'the typed and the added text are too long together',
      base: 'one',
      typed: 'x'.repeat(19_990),
      saved: `one\n${'y'.repeat(11)}`,
    },
  ])('leaves the choice to the user when $what', ({ base, typed, saved }) => {
    expect(mergeLines(base, typed, saved)).toBeNull()
  })

  test.each([
    {
      what: 'keeps the order of the user when nobody else saved',
      base: [A, B],
      typed: [B, A],
      saved: [A, B],
      merged: [B, A],
    },
    {
      what: 'adds the links of both',
      base: [A],
      typed: [A, B],
      saved: [A, C],
      merged: [A, C, B],
    },
    {
      what: 'takes away what the user removed and keeps what was added',
      base: [A, B],
      typed: [A],
      saved: [A, B, C],
      merged: [A, C],
    },
    {
      what: 'does not bring back what was removed elsewhere',
      base: [A, B],
      typed: [A, B, C],
      saved: [A],
      merged: [A, C],
    },
    {
      what: 'has a link once that both added',
      base: [],
      typed: [C],
      saved: [C],
      merged: [C],
    },
  ])('$what', ({ base, typed, saved, merged }) => {
    // Act: the note is in conflict, which does not touch the links
    const { links } = mergeNoteEdits({
      base: { note: 'one', links: base },
      typed: { note: 'mine', links: typed },
      saved: { note: 'theirs', links: saved },
    })

    // Assert
    expect(links).toEqual(merged)
  })
})
