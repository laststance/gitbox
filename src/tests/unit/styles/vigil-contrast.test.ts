/**
 * Unit Tests: contrast of the rows of Vigil in every theme
 *
 * The 13 weeks are the only sign of who worked on a repository when, and the
 * marks the only sign of CI. Both stand on the two fills of a row: at rest
 * (`bg-card`), and under the pointer or with the focus (`bg-muted/25`). The
 * texts of a row are in repository-inbox-contrast.test.ts, which has the same
 * fills; what stands on the page itself is here.
 *
 * @see src/components/Portfolio/WeekBand.tsx
 * @see src/components/Portfolio/CiMark.tsx
 * @see src/components/Portfolio/VigilLane.tsx
 */

import { expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  AA_TEXT_CONTRAST,
  contrastRatio,
  paintOver,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

// Value: protects=every week of the band and every mark can be seen on a row, in every theme; fails_when=a theme or a class gives one a weaker color (--success is 2.98:1 in the light theme); why_new=--link and --warning were never held as fills on a row; seam=the CSS is read as text; no_claim=the height of the pieces
test.each(THEME_SELECTORS)(
  'the weeks and the marks can be told from a row: %s',
  (themeSelector) => {
    // Arrange
    const card = readThemeColor(themeSelector, 'card')
    const hovered = paintOver(
      readThemeColor(themeSelector, 'muted'),
      card,
      0.25,
    )

    // Assert
    for (const token of [
      'link',
      'warning',
      'muted-foreground',
      'destructive',
    ]) {
      const color = readThemeColor(themeSelector, token)
      for (const fill of [card, hovered]) {
        expect(contrastRatio(color, fill), token).toBeGreaterThanOrEqual(
          AA_ICON_CONTRAST,
        )
      }
    }
  },
)

// Value: protects=the marks of the lanes, their numbers and the sentence of an empty lane can be read on the page; fails_when=a theme makes one weaker; why_new=no other page writes --warning and --destructive marks on the page itself; seam=as above; no_claim=none beyond protects
test.each(THEME_SELECTORS)(
  'the titles of the lanes can be read on the page: %s',
  (themeSelector) => {
    // Arrange
    const page = readThemeColor(themeSelector, 'background')

    // Assert
    for (const [token, least] of [
      ['muted-foreground', AA_TEXT_CONTRAST],
      ['warning', AA_ICON_CONTRAST],
      ['destructive', AA_ICON_CONTRAST],
    ] as const) {
      expect(
        contrastRatio(readThemeColor(themeSelector, token), page),
        token,
      ).toBeGreaterThanOrEqual(least)
    }
  },
)
