/**
 * Unit Tests: hairlines made of the text color, in every theme
 *
 * Two lines are the text color at a part of its opacity: the one around a
 * swatch of the theme menu, and the border of a board card under the pointer.
 * The first has to show although the swatch can have the color of the menu.
 * The second has to change on hover without the jump to near white it made
 * with `--primary` in the dark themes (issue #369).
 *
 * @see src/components/ThemeToggle/ThemeToggle.tsx
 * @see src/components/Boards/BoardCard.tsx
 */

import { describe, expect, test } from 'vitest'

import {
  contrastRatio,
  paintOver,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

describe('the line around a swatch of the theme menu', () => {
  test.each(THEME_SELECTORS)('shows on the menu: %s', (themeSelector) => {
    // Arrange
    const menu = readThemeColor(themeSelector, 'popover')
    const text = readThemeColor(themeSelector, 'foreground')

    // Act: border-foreground/30
    const contrast = contrastRatio(paintOver(text, menu, 0.3), menu)

    // Assert
    expect(contrast).toBeGreaterThanOrEqual(1.5)
  })
})

describe('the border of a board card under the pointer', () => {
  test.each(THEME_SELECTORS)(
    'can be seen and stays far from the text color: %s',
    (themeSelector) => {
      // Arrange
      const page = readThemeColor(themeSelector, 'background')
      const text = readThemeColor(themeSelector, 'foreground')

      // Act: hover:border-foreground/25
      const onHover = contrastRatio(paintOver(text, page, 0.25), page)

      // Assert
      expect(onHover).toBeGreaterThanOrEqual(1.5)
      expect(onHover).toBeLessThan(3)
    },
  )
})
