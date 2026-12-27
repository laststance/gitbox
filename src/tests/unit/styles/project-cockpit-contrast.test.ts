/**
 * Unit Tests: contrast of the cards of Project Cockpit in every theme
 *
 * The next action stands on the color of a column, inside the card. Muted text
 * on that color is in surface-steps.test.ts, links on the card in
 * link-color-contrast.test.ts, and the mark of the health on the card in
 * repository-inbox-contrast.test.ts.
 *
 * @see src/components/Portfolio/CockpitCard.tsx
 */

import { expect, test } from 'vitest'

import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  DARK_THEME_SELECTORS,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

test.each(THEME_SELECTORS)(
  'the next action and "Set next action" can be read: %s',
  (themeSelector) => {
    // Arrange: a light theme takes its muted fill for a column
    const fill = readThemeColor(
      themeSelector,
      DARK_THEME_SELECTORS.includes(themeSelector) ? 'column' : 'muted',
    )

    // Assert
    for (const token of ['foreground', 'link']) {
      expect(
        contrastRatio(readThemeColor(themeSelector, token), fill),
        token,
      ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    }
  },
)
