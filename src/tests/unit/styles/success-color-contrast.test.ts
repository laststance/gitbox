/**
 * Unit Tests: contrast of `--success` as text
 *
 * The address of a link is drawn in it after a save (`EditableUrlItem`), in the
 * note dialog. No named theme has a value of its own: a light one takes that of
 * `:root`, a dark one that of `.dark`.
 *
 * @see src/styles/globals.css
 * @see src/components/ui/editable-url-item.tsx
 */

import { expect, test } from 'vitest'

import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  DARK_THEME_SELECTORS,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

// Value: protects=the address that was just saved can be read in every theme; fails_when=--success gets lighter in the light themes, where it was 2.72:1, or a theme gets darker dialogs; why_new=no test computed this color; seam=none; no_claim=that the color stays long enough
test.each(THEME_SELECTORS)(
  'the address that was saved can be read on a card and a dialog: %s',
  (themeSelector) => {
    const success = readThemeColor(
      DARK_THEME_SELECTORS.includes(themeSelector) ? '.dark' : ':root',
      'success',
    )

    for (const surface of ['card', 'popover']) {
      expect(
        contrastRatio(success, readThemeColor(themeSelector, surface)),
        surface,
      ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    }
  },
)
