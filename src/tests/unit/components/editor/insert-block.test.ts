/**
 * Unit Tests: insertBlock and setBlockType
 *
 * On an editor with the plugins of the note. What the menus offer is checked in
 * a browser (e2e/logged-in/note-modal.spec.ts).
 *
 * @see src/components/editor/transforms.ts
 */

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
