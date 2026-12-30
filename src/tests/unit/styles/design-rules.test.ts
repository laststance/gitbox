/**
 * Unit Tests: rules of DESIGN.md that a class name can break
 *
 * They read the source, so they fail for a new file too.
 *
 * @see DESIGN.md
 */

import { expect, test } from 'vitest'

import { findClassNames, readSourceFiles } from './source-files'

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'

test('the rules look at the files they are about', () => {
  const names = readSourceFiles().map(({ name }) => name)

  expect(names).toContain('button.tsx')
  expect(names).toContain('CommentDisplay.tsx')
  expect(names.some((name) => name.includes('.stories.'))).toBe(false)
})

// Value: protects=every page follows the theme; fails_when=a class names a color of Tailwind, as the privacy page and the terms did 89 times; why_new=issue #470; seam=the source is read, not the page; no_claim=that the token is the right one, and colors written as a value
test('no class names a color outside the tokens, but for comments and pictures', () => {
  expect(
    findClassNames(
      new RegExp(
        `\\b(?:text|bg|border|ring|fill|stroke|from|via|to|decoration|outline)-(?:${PALETTE})-\\d{2,3}\\b`,
        'g',
      ),
      [
        'CommentDisplay.tsx',
        'CommentActionsMenu.tsx',
        'KanbanPreview.tsx',
        'link-node.tsx',
      ],
    ),
  ).toEqual([])
})

// Value: protects=muted text can be read; fails_when=it gets a part of its opacity, as four texts had (2.0:1 to 3.4:1); why_new=the contrast tests compute the token, not a class with an opacity; seam=the source is read; no_claim=contrast on an image
test('muted text has its full color, but for two icons', () => {
  expect(
    findClassNames(/text-muted-foreground\/\d+/g, [
      'ColumnCards.tsx',
      'not-found.tsx',
    ]),
  ).toEqual([])
})

// Value: protects=who uses the keyboard finds the same ring on every control; fails_when=a control has a thinner or thicker ring, or one in another color, as 11 files had; why_new=focus-ring-contrast.test.ts computes the token only; seam=the source is read; no_claim=that nothing cuts the ring off
test('a focus ring is 2px in the color of the ring, but for three fields that show it on what is around them', () => {
  const wrongRing =
    /\b(?:focus|focus-visible|focus-within):ring-(?!2(?![\w-])|ring(?![\w/-])|inset|offset-)[^\s'"`]+/g

  // What the expression takes for wrong
  expect(
    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus:ring-offset-2'.match(
      wrongRing,
    ),
  ).toBeNull()
  expect(
    'focus-visible:ring-0 focus:ring-4 focus:ring-[3px] focus-within:ring-accent focus:ring-ring/50'.match(
      wrongRing,
    ),
  ).toHaveLength(5)

  expect(
    findClassNames(wrongRing, [
      'CommentInlineEdit.tsx',
      'link-toolbar.tsx',
      'table-node.tsx',
    ]),
  ).toEqual([])
})
