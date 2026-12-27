/**
 * Unit Tests: contrast of the rows of Repository Inbox in every theme
 *
 * Computes what a row paints on its fills: at rest (`bg-card`), and under the
 * pointer or selected (`bg-muted/25`). The bar above
 * the list and a link in the panel stand on fills other tests cover
 * (link-color-contrast.test.ts, accent-fill-contrast.test.ts).
 *
 * @see src/components/Portfolio/RepositoryRow.tsx
 * @see src/components/Portfolio/RepositoryHealth.tsx
 * @see src/components/Portfolio/CiFailingBadge.tsx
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

/** The two fills of a row. */
function readRowFills(themeSelector: string): Srgb[] {
  const card = readThemeColor(themeSelector, 'card')
  return [card, paintOver(readThemeColor(themeSelector, 'muted'), card, 0.25)]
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

/** The badge stands on a row, and on a card of the other two pages (`bg-card`). */
test.each(THEME_SELECTORS)(
  'the mark and the label of "CI failing" can be told from its tint: %s',
  (themeSelector) => {
    // Arrange
    const destructive = readThemeColor(themeSelector, 'destructive')
    const tints = readRowFills(themeSelector).map((fill) =>
      paintOver(destructive, fill, 0.1),
    )

    // Assert
    expect(lowestContrast(destructive, tints)).toBeGreaterThanOrEqual(
      AA_ICON_CONTRAST,
    )
    expect(
      lowestContrast(readThemeColor(themeSelector, 'foreground'), tints),
    ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
  },
)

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
