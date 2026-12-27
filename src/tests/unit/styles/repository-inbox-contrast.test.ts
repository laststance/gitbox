/**
 * Unit Tests: contrast of the rows of Repository Inbox in every theme
 *
 * Computes what a row paints on its fills: at rest (`bg-card`), under the
 * pointer (`hover:bg-muted/25`) and selected (`bg-muted/40`). The bar above
 * the list and a link in the panel stand on fills other tests cover
 * (link-color-contrast.test.ts, accent-fill-contrast.test.ts).
 *
 * @see src/components/Portfolio/RepositoryRow.tsx
 * @see src/components/Portfolio/RepositoryHealth.tsx
 */

import { describe, expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  AA_TEXT_CONTRAST,
  contrastRatio,
  paintOver,
  readThemeColor,
  type Srgb,
  THEME_SELECTORS,
} from './theme-color-math'

/** The three fills of a row. */
function readRowFills(themeSelector: string): Srgb[] {
  const card = readThemeColor(themeSelector, 'card')
  return [
    card,
    paintOver(readThemeColor(themeSelector, 'muted'), card, 0.25),
    paintOver(readThemeColor(themeSelector, 'muted'), card, 0.4),
  ]
}

const lowestContrast = (color: Srgb, fills: Srgb[]): number =>
  Math.min(...fills.map((fill) => contrastRatio(color, fill)))

describe('a row of Repository Inbox', () => {
  test.each(THEME_SELECTORS)(
    'its name, its muted text and the mark of Review can be read: %s',
    (themeSelector) => {
      // Arrange
      const fills = readRowFills(themeSelector)

      // Assert
      for (const token of ['foreground', 'muted-foreground', 'warning']) {
        expect(
          lowestContrast(readThemeColor(themeSelector, token), fills),
          token,
        ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      }
    },
  )

  test.each(THEME_SELECTORS)(
    'its checkbox can be seen, checked or not: %s',
    (themeSelector) => {
      // Arrange
      const primary = readThemeColor(themeSelector, 'primary')

      // Assert
      expect(
        lowestContrast(primary, readRowFills(themeSelector)),
      ).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
    },
  )
})

test.each(THEME_SELECTORS)(
  'the progress "out of Inbox" can be told from its track: %s',
  (themeSelector) => {
    expect(
      contrastRatio(
        readThemeColor(themeSelector, 'link'),
        readThemeColor(themeSelector, 'muted'),
      ),
    ).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
  },
)
