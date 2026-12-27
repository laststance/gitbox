/**
 * Unit Tests: the steps between the surfaces of a board
 *
 * A board is three surfaces on top of each other: the page, a column and a
 * card. No line is drawn around a column, so the fills alone have to tell
 * them apart. On the default dark theme a card was 1.10:1 on the page and a
 * column had no fill at all: a board read as text on black.
 *
 * WCAG asks for no contrast between surfaces. The numbers here are the steps
 * the themes have, held so that a theme added later does not lose them.
 *
 * @see src/styles/globals.css
 * @see src/styles/themes.css
 */

import { describe, expect, test } from 'vitest'

import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  DARK_THEME_SELECTORS,
  readThemeColor,
  relativeLuminance,
  THEME_SELECTORS,
} from './theme-color-math'

/** The column of a light theme is its muted fill (`--column` in globals.css). */
const readColumnColor = (themeSelector: string) =>
  readThemeColor(
    themeSelector,
    DARK_THEME_SELECTORS.includes(themeSelector) ? 'column' : 'muted',
  )

describe('the surfaces of a board', () => {
  // Value: protects=a card stands out from its column and a column from the page, in every theme; fails_when=a theme gives two of them one color, or makes a card darker than its column; why_new=the other tests compute text on a surface, never two surfaces; seam=none; no_claim=how strong the difference looks on a given screen
  test.each(THEME_SELECTORS)(
    'a card is lighter than its column, and the column differs from the page: %s',
    (themeSelector) => {
      // Arrange
      const page = readThemeColor(themeSelector, 'background')
      const column = readColumnColor(themeSelector)
      const card = readThemeColor(themeSelector, 'card')

      // Act
      const columnOnPage = contrastRatio(column, page)
      const cardOnColumn = contrastRatio(card, column)

      // Assert
      expect(columnOnPage).toBeGreaterThanOrEqual(1.05)
      expect(cardOnColumn).toBeGreaterThanOrEqual(1.06)
      // The ratio does not say which of the two is the lighter one
      expect(relativeLuminance(card)).toBeGreaterThan(relativeLuminance(column))
    },
  )

  // Value: protects=a menu opened over a card is not darker than the card; fails_when=a dark theme raises its cards and forgets its menus; why_new=menus were the darker of the two in six dark themes; seam=none; no_claim=who uses the color; dialogs-and-forms.spec.ts asks a dialog
  test.each(THEME_SELECTORS)(
    'a menu has the color of a card: %s',
    (themeSelector) => {
      // Act
      const menuOnCard = contrastRatio(
        readThemeColor(themeSelector, 'popover'),
        readThemeColor(themeSelector, 'card'),
      )

      // Assert
      expect(menuOnCard).toBe(1)
    },
  )

  // Value: protects=the name of a column, its card count and "Add Repositories" can be read; fails_when=a column gets a fill too close to muted text; why_new=they stood on the page before the column had a fill; seam=none; no_claim=that the elements carry the color
  test.each(THEME_SELECTORS)(
    'muted text can be read on a column: %s',
    (themeSelector) => {
      // Act
      const contrast = contrastRatio(
        readThemeColor(themeSelector, 'muted-foreground'),
        readColumnColor(themeSelector),
      )

      // Assert
      expect(contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    },
  )
})
