/**
 * Unit Tests: contrast of the beacon and of the popover of an onboarding
 *
 * driver.js draws the popover as plain elements, and
 * src/components/Onboarding/onboarding.css gives them the tokens of the theme.
 *
 * @see src/components/Onboarding/onboarding.css
 * @see src/styles/themes.css
 */

import { describe, expect, test } from 'vitest'

import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

/** WCAG 1.4.11: what has to be seen to use a control. */
const AA_GRAPHIC_CONTRAST = 3

describe.each(THEME_SELECTORS)('in the theme %s', (themeSelector) => {
  const contrastOf = (color: string, surface: string): number =>
    contrastRatio(
      readThemeColor(themeSelector, color),
      readThemeColor(themeSelector, surface),
    )

  // Value: protects=the dot beside a title is seen in every theme; fails_when=a theme gets another page color or no beacon color of its own; why_new=new token; seam=none; no_claim=the pulse around it, which is decoration
  test('the beacon stands out from the page', () => {
    expect(contrastOf('beacon', 'background')).toBeGreaterThanOrEqual(
      AA_GRAPHIC_CONTRAST,
    )
  })

  // Value: protects=the text of a step, its number and its buttons can be read in every theme; fails_when=a token of the popover changes; why_new=new surface; seam=the tokens are read, not the painted pixels; no_claim=none beyond protects
  test('the text of the popover can be read', () => {
    for (const color of ['popover-foreground', 'muted-foreground']) {
      expect(contrastOf(color, 'popover'), color).toBeGreaterThanOrEqual(
        AA_TEXT_CONTRAST,
      )
    }
    expect(contrastOf('primary-foreground', 'primary')).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    )
  })
})
