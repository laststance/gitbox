/**
 * Unit Tests: insertBlock and setBlockType
 *
 * On an editor with the plugins of the note. What the menus offer is checked in
 * a browser (e2e/logged-in/note-modal.spec.ts).
 *
 * @see src/components/editor/transforms.ts
 */

import type { TElement } from 'platejs'
import { createPlateEditor } from 'platejs/react'
import { expect, test } from 'vitest'

import { EditorPlugins } from '@/components/editor/plugins/editor-plugins'
import { insertBlock, setBlockType } from '@/components/editor/transforms'

/** An editor with these lines and the cursor in the last one. */
function buildEditor(...lines: string[]): ReturnType<typeof createPlateEditor> {
  const editor = createPlateEditor({
    plugins: EditorPlugins,
    value: lines.map((text) => ({ type: 'p', children: [{ text }] })),
  })
  editor.tf.select(editor.api.end([]))
  return editor
}

const typesOf = ({
  children,
}: ReturnType<typeof createPlateEditor>): unknown[] =>
  children.map(({ type }) => type)

// Value: protects=the block takes the place of the empty line it was asked for in, without an error; fails_when=the line stays above it, as it did above a table, or a plugin is asked for that is not loaded; why_new=issue #479; seam=none; no_claim=how it looks
test.each([
  ['a heading', 'h1'],
  ['a quote', 'blockquote'],
  ['code', 'code_block'],
  ['a table', 'table'],
])('%s takes the place of the empty line', (_name, type) => {
  const editor = buildEditor('Before', '')

  insertBlock(editor, type, { upsert: true })

  expect(typesOf(editor)).toEqual(['p', type])
})

// Value: protects=a list, which is a paragraph with a style, takes the place of the empty line too; fails_when=the empty paragraph is taken for the list or stays beside it; why_new=as above; seam=none; no_claim=as above
test('a list takes the place of the empty line', () => {
  const editor = buildEditor('Before', '')

  insertBlock(editor, 'disc', { upsert: true })

  expect(editor.children).toMatchObject([
    { type: 'p', children: [{ text: 'Before' }] },
    { type: 'p', listStyleType: 'disc' },
  ])
})

// Value: protects=no text is lost: a block that is asked for in a line with text comes below it; fails_when=the line is removed; why_new=the removal is by place now; seam=none; no_claim=as above
test('a line with text stays above the block', () => {
  const editor = buildEditor('Before', 'With text')

  insertBlock(editor, 'h1')

  expect(typesOf(editor)).toEqual(['p', 'p', 'h1'])
  expect(editor.children[1]).toMatchObject({
    children: [{ text: 'With text' }],
  })
})

// Value: protects=what is typed next is in the block that was chosen; fails_when=the cursor stays in the block above, as it did for a quote, whose text is wrapped after it was made; why_new=issue #494, the tests above look at the blocks and not at the cursor; seam=none; no_claim=where the browser draws the cursor
test.each([
  ['a paragraph', 'p'],
  ['a heading', 'h1'],
  ['a quote', 'blockquote'],
  ['code', 'code_block'],
  ['a table', 'table'],
  ['a list', 'disc'],
])('the next letters are in %s that was inserted', (_name, type) => {
  const editor = buildEditor('Before', 'With text')

  insertBlock(editor, type, { upsert: true })
  editor.tf.insertText('typed')

  expect(editor.api.string([0])).toBe('Before')
  expect(editor.api.string([1])).toBe('With text')
  expect(editor.api.string([2])).toBe('typed')
})

// Value: protects=a line that is turned into another block keeps its text and the cursor at its end; fails_when=the next letters are in the line above, as for a quote; why_new=as above; seam=none; no_claim=as above
test.each([
  ['a heading', 'h1'],
  ['a quote', 'blockquote'],
  ['code', 'code_block'],
  ['a list', 'disc'],
])('a line turned into %s goes on where it was', (_name, type) => {
  const editor = buildEditor('Before', 'With text')

  setBlockType(editor, type)
  editor.tf.insertText(' typed')

  expect(editor.children).toHaveLength(2)
  expect(editor.api.string([0])).toBe('Before')
  expect(editor.api.string([1])).toBe('With text typed')
})

// Value: protects=Quote in a quote changes nothing; fails_when=a quote is made inside of the quote; why_new=as above; seam=none; no_claim=a way out of a quote
test('a quote that is turned into a quote stays one', () => {
  const editor = buildEditor('Before', 'With text')
  setBlockType(editor, 'blockquote')

  setBlockType(editor, 'blockquote')

  expect(editor.children).toMatchObject([
    { type: 'p', children: [{ text: 'Before' }] },
    {
      type: 'blockquote',
      children: [{ type: 'p', children: [{ text: 'With text' }] }],
    },
  ])
})

// Value: protects=Quote quotes what is not quoted yet, and nothing twice; fails_when=one quote in the selection keeps the rest from being quoted, or a quote goes around it; why_new=found by the review of issue #494; seam=none; no_claim=as above
test('a selection with a quote in it is quoted around that quote', () => {
  const editor = buildEditor('First', 'Quoted', 'Last')
  setBlockType(editor, 'blockquote', { at: [1] })
  editor.tf.select([])

  setBlockType(editor, 'blockquote')

  expect(editor.children).toMatchObject(
    ['First', 'Quoted', 'Last'].map((text) => ({
      type: 'blockquote',
      children: [{ type: 'p', children: [{ text }] }],
    })),
  )
})

// Value: protects=several lines become one quote; fails_when=each line gets one of its own; why_new=as above; seam=none; no_claim=as above
test('the lines of a selection are one quote', () => {
  const editor = buildEditor('First', 'Last')
  editor.tf.select([])

  setBlockType(editor, 'blockquote')

  expect(editor.children).toMatchObject([
    {
      type: 'blockquote',
      children: [
        { type: 'p', children: [{ text: 'First' }] },
        { type: 'p', children: [{ text: 'Last' }] },
      ],
    },
  ])
})

// Value: protects=a list item that is quoted is a line of the quote; fails_when=it keeps its mark and its indent in the quote; why_new=as above, the quote did take them away before; seam=none; no_claim=a list that is made inside of a quote
test('a list item that is turned into a quote loses its mark', () => {
  const editor = buildEditor('Before', 'Item')
  setBlockType(editor, 'disc')

  setBlockType(editor, 'blockquote')

  expect(editor.children).toHaveLength(2)
  const [item] = editor.children[1]?.children ?? []
  expect(item).toMatchObject({ type: 'p', children: [{ text: 'Item' }] })
  expect(item).not.toHaveProperty('listStyleType')
  expect(item).not.toHaveProperty('indent')
})

// Value: protects=a table keeps its cells; fails_when=one quote goes around the texts of two cells: it goes around the cells, and the table loses them; why_new=found by the review of issue #494; seam=none; no_claim=whole cells that are selected as cells
test('the texts of two cells are quoted each in its cell', () => {
  const cell = (text: string): TElement => ({
    type: 'td',
    children: [{ type: 'p', children: [{ text }] }],
  })
  const editor = createPlateEditor({
    plugins: EditorPlugins,
    value: [
      {
        type: 'table',
        children: [{ type: 'tr', children: [cell('Left'), cell('Right')] }],
      },
    ],
  })
  editor.tf.select([])

  setBlockType(editor, 'blockquote')

  const quotedCell = (text: string): TElement => ({
    type: 'td',
    children: [
      {
        type: 'blockquote',
        children: [{ type: 'p', children: [{ text }] }],
      },
    ],
  })
  expect(editor.children).toMatchObject([
    {
      type: 'table',
      children: [
        { type: 'tr', children: [quotedCell('Left'), quotedCell('Right')] },
      ],
    },
  ])
})

// Value: protects=code stays code; fails_when=a quote goes between a code block and its lines; why_new=as above; seam=none; no_claim=as above
test('a code block is quoted as a whole', () => {
  const editor = createPlateEditor({
    plugins: EditorPlugins,
    value: [
      { type: 'p', children: [{ text: 'Before' }] },
      {
        type: 'code_block',
        children: [
          { type: 'code_line', children: [{ text: 'a' }] },
          { type: 'code_line', children: [{ text: 'b' }] },
        ],
      },
    ],
  })
  editor.tf.select([])

  setBlockType(editor, 'blockquote')

  expect(editor.children).toMatchObject([
    {
      type: 'blockquote',
      children: [
        { type: 'p', children: [{ text: 'Before' }] },
        {
          type: 'code_block',
          children: [
            { type: 'code_line', children: [{ text: 'a' }] },
            { type: 'code_line', children: [{ text: 'b' }] },
          ],
        },
      ],
    },
  ])
})
