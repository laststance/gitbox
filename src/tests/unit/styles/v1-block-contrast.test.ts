/**
 * Unit Tests: contrast of the v1 block of a card in every theme
 *
 * The block has no fill of its own, so everything in it stands on the card:
 * the header, the definition and an open step in the text color, a done step
 * and "No steps left" muted, and the border of an unticked tick box, which no
 * card showed before. The badge of a draft has a fill of its own.
 * `link-color-contrast.test.ts` covers the links Proof and Release on a card.
 *
 * These tests read the tokens from src/styles/globals.css and
 * src/styles/themes.css and compute the WCAG contrast. They do not ask a
 * browser what it paints.
 *
 * @see src/components/Board/V1Block.tsx
 */

import { describe, expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  AA_TEXT_CONTRAST,
  contrastRatio,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

describe('the v1 block on a card', () => {
  test.each(THEME_SELECTORS)(
    'an open step and a done step can be read: %s',
    (themeSelector) => {
      // Arrange
      const card = readThemeColor(themeSelector, 'card')

      // Act
      const openStep = contrastRatio(
        readThemeColor(themeSelector, 'foreground'),
        card,
      )
      const doneStep = contrastRatio(
        readThemeColor(themeSelector, 'muted-foreground'),
        card,
      )

      // Assert
      expect(openStep).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      expect(doneStep).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    },
  )

  test.each(THEME_SELECTORS)(
    'an unticked tick box can be seen: %s',
    (themeSelector) => {
      // Act: the box is its border, drawn in the primary color
      const tickBox = contrastRatio(
        readThemeColor(themeSelector, 'primary'),
        readThemeColor(themeSelector, 'card'),
      )

      // Assert
      expect(tickBox).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
    },
  )

  // Value: protects=a draft, which waits for its owner, says so in every theme; fails_when=a theme gives the badge a label close to its fill; why_new=no badge stood on a card before; seam=none; no_claim=how far the fill stands out from the card
  test.each(THEME_SELECTORS)(
    'the badge "Draft" can be read: %s',
    (themeSelector) => {
      // Act
      const label = contrastRatio(
        readThemeColor(themeSelector, 'secondary-foreground'),
        readThemeColor(themeSelector, 'secondary'),
      )

      // Assert
      expect(label).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    },
  )
})
