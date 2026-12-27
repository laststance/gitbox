/**
 * Unit Tests: contrast of Focus Board in every theme
 *
 * The marks for the places in `Now` stand on a column. A taken one is the
 * link color, or the warning color above the limit, and a free one a tenth of
 * the text color: a taken one has to stand out from both. The name of a
 * column, its number and its hint are text on a column, the message about the
 * limit is text on the page. The frame of the column a card is dropped on and
 * the ring of a handle are the link color. What a card shows is covered by
 * `v1-block-contrast.test.ts` and `link-color-contrast.test.ts`.
 *
 * These tests compute the WCAG contrast from the tokens. They do not ask a
 * browser what it paints.
 *
 * @see src/components/Portfolio/FocusColumn.tsx
 */

import { describe, expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  AA_TEXT_CONTRAST,
  contrastRatio,
  DARK_THEME_SELECTORS,
  paintOver,
  readThemeColor,
  THEME_SELECTORS,
  type Srgb,
} from './theme-color-math'

/** The column of a light theme is its muted fill (`--column` in globals.css). */
const readColumnColor = (themeSelector: string): Srgb =>
  readThemeColor(
    themeSelector,
    DARK_THEME_SELECTORS.includes(themeSelector) ? 'column' : 'muted',
  )

describe('Focus Board', () => {
  test.each(THEME_SELECTORS)(
    'a taken place in Now stands out from the column and from a free one: %s',
    (themeSelector) => {
      // Arrange
      const column = readColumnColor(themeSelector)
      const freePlace = paintOver(
        readThemeColor(themeSelector, 'foreground'),
        column,
        0.1,
      )

      // Act + Assert
      for (const token of ['link', 'warning']) {
        const takenPlace = readThemeColor(themeSelector, token)
        expect(contrastRatio(takenPlace, column)).toBeGreaterThanOrEqual(
          AA_ICON_CONTRAST,
        )
        expect(contrastRatio(takenPlace, freePlace)).toBeGreaterThanOrEqual(
          AA_ICON_CONTRAST,
        )
      }
    },
  )

  test.each(THEME_SELECTORS)(
    'the texts on a column and the message about the limit can be read: %s',
    (themeSelector) => {
      // Arrange
      const column = readColumnColor(themeSelector)

      // Act + Assert
      for (const token of ['foreground', 'muted-foreground']) {
        expect(
          contrastRatio(readThemeColor(themeSelector, token), column),
        ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      }
      expect(
        contrastRatio(
          readThemeColor(themeSelector, 'warning'),
          readThemeColor(themeSelector, 'background'),
        ),
      ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    },
  )

  test.each(THEME_SELECTORS)(
    'the ring of a handle and the frame of a column can be seen: %s',
    (themeSelector) => {
      // Arrange
      const ring = readThemeColor(themeSelector, 'link')

      // Act + Assert
      for (const token of ['card', 'background']) {
        expect(
          contrastRatio(ring, readThemeColor(themeSelector, token)),
        ).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
      }
    },
  )
})
