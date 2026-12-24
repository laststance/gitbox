/**
 * Unit Tests: contrast of the label on the main button
 *
 * Add Repositories, the main action of a board, is a filled button with a
 * 12px label. `Button` paints it `bg-primary`, and `bg-primary/90` under the
 * pointer, over whatever is behind it.
 *
 * @see src/components/ui/button.tsx
 * @see src/tests/unit/styles/theme-color-math.ts
 */

import { describe, expect, test } from 'vitest'

import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  paintOver,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

describe('the label of the main button', () => {
  // Value: protects=Add Repositories and Create Board can be read in every theme, under the pointer too; fails_when=a theme gets a primary its label is too close to; why_new=the label was 14px and outlined on the board, and no test computed the pair; seam=none; no_claim=that the buttons carry the two colors
  test.each(THEME_SELECTORS)(
    'can be read at rest and on hover: %s',
    (themeSelector) => {
      // Arrange
      const label = readThemeColor(themeSelector, 'primary-foreground')
      const fill = readThemeColor(themeSelector, 'primary')
      const page = readThemeColor(themeSelector, 'background')

      // Act
      const contrastAtRest = contrastRatio(label, fill)
      const contrastOnHover = contrastRatio(label, paintOver(fill, page, 0.9))

      // Assert
      expect(contrastAtRest).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      expect(contrastOnHover).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    },
  )
})
