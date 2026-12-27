/**
 * Unit Tests: contrast of the focus ring in every theme
 *
 * `--ring` is the color of `ring-ring`, the ring around the control that has
 * the keyboard focus, and of the browser's own outline around a control that
 * draws no ring (`outline-ring` on every element in globals.css). It is also
 * the frame of the column a card of Focus Board is dropped on. Without it
 * nobody who uses a keyboard knows where they are, so WCAG 1.4.11 asks for
 * 3:1 against what it lies on.
 *
 * These tests compute that from the tokens. They do not ask a browser what it
 * paints, and they say nothing about a ring on a filled control.
 *
 * @see src/styles/globals.css
 * @see src/styles/themes.css
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  contrastRatio,
  DARK_THEME_SELECTORS,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

/**
 * The surfaces a focused control stands on. The column of a light theme is its
 * muted fill (`--column` in globals.css).
 *
 * @param themeSelector - Selector of the block, as written in the CSS.
 */
const readSurfaceTokens = (themeSelector: string): string[] => [
  'background',
  'card',
  'popover',
  DARK_THEME_SELECTORS.includes(themeSelector) ? 'column' : 'muted',
]

describe('the focus ring', () => {
  // Value: protects=who uses the keyboard sees which control has the focus, in every theme; fails_when=a theme gets a ring close to its cards or columns, as the system light theme (2.38:1), Sunrise and Plum had; why_new=the other tests compute text and fills, never the ring; seam=none; no_claim=a ring on a filled control or on a comment
  test.each(THEME_SELECTORS)(
    'can be seen on the page, a card, a menu and a column: %s',
    (themeSelector) => {
      // Arrange
      const ring = readThemeColor(themeSelector, 'ring')

      // Act
      const lowestContrast = Math.min(
        ...readSurfaceTokens(themeSelector).map((token) =>
          contrastRatio(ring, readThemeColor(themeSelector, token)),
        ),
      )

      // Assert
      expect(lowestContrast).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
    },
  )

  // Value: protects=a link or a control without a ring of its own shows its focus as well; fails_when=the outline gets a part of the ring's opacity again (it was half); why_new=the test above reads the color, not how it is applied; seam=reads the CSS text; no_claim=an element that takes its outline away
  test('is the whole color in the outline of every other element', () => {
    // Arrange
    const globalStyles = readFileSync(
      join(process.cwd(), 'src/styles/globals.css'),
      'utf8',
    )

    // Act
    const outlineRule = /@apply border-border (outline-ring\S*);/.exec(
      globalStyles,
    )?.[1]

    // Assert
    expect(outlineRule).toBe('outline-ring')
  })
})
