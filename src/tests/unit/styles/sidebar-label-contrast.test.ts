/**
 * Unit Tests: colors of the sidebar in every theme
 *
 * The sidebar has the colors of the theme that is on: the fill of a column,
 * the text color and the border. Until Issue #369 it kept the neutral colors
 * of the system default in all 14 themes. On that fill stand:
 * - the rows at rest: `text-muted-foreground`
 * - the row under the pointer: `text-sidebar-foreground` on
 *   `bg-sidebar-foreground/5`
 * - the row of the page the user is on: `text-sidebar-foreground` on
 *   `bg-sidebar-foreground/10`
 * - the logo: `text-link`
 *
 * Sidebar.test.tsx checks that the rows carry these classes, and
 * sidebar-rows.spec.ts asks a browser what it paints.
 *
 * @see src/components/Sidebar/sidebar-row.ts
 * @see src/styles/globals.css
 * @see src/tests/unit/styles/theme-color-math.ts
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import {
  AA_ICON_CONTRAST,
  AA_TEXT_CONTRAST,
  contrastRatio,
  paintOver,
  readColumnColor,
  readThemeColor,
  THEME_SELECTORS,
} from './theme-color-math'

/** How much of the text color the fill of a row paints over the sidebar. */
const HOVERED_ROW_OPACITY = 0.05
const CURRENT_ROW_OPACITY = 0.1

describe('the colors of the sidebar', () => {
  // Value: protects=the sidebar follows the theme, and the tests below compute the colors it has; fails_when=a theme or .dark writes a sidebar color of its own; why_new=the sidebar was neutral in every theme; seam=reads the CSS text; no_claim=what a browser resolves (sidebar-rows.spec.ts)
  test('come from the tokens of the theme that is on, written once for all themes', () => {
    // Arrange
    const styles = ['globals.css', 'themes.css']
      .map((file) =>
        readFileSync(join(process.cwd(), 'src/styles', file), 'utf8'),
      )
      .join('\n')

    // Act: the custom properties, not the names Tailwind gives them
    const sidebarTokens = styles.match(/^ {2}--sidebar[\w-]*: .+;$/gm)

    // Assert
    expect(sidebarTokens).toEqual([
      '  --sidebar: var(--column);',
      '  --sidebar-foreground: var(--foreground);',
      '  --sidebar-border: var(--border);',
    ])
  })

  test.each(THEME_SELECTORS)(
    'the row of the page the user is on is readable, and its fill differs from the sidebar: %s',
    (themeSelector) => {
      // Arrange
      const sidebar = readColumnColor(themeSelector)
      const label = readThemeColor(themeSelector, 'foreground')
      const currentRow = paintOver(label, sidebar, CURRENT_ROW_OPACITY)

      // Act
      const labelOnRow = contrastRatio(label, currentRow)
      const rowOnSidebar = contrastRatio(currentRow, sidebar)

      // Assert: with the theme color at 10% the fill was 1.07:1 in Plum and Rust
      expect(labelOnRow).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      expect(rowOnSidebar).toBeGreaterThanOrEqual(1.15)
    },
  )

  test.each(THEME_SELECTORS)(
    'the row under the pointer is readable, and its fill can be told from the sidebar and from the current row: %s',
    (themeSelector) => {
      // Arrange
      const sidebar = readColumnColor(themeSelector)
      const label = readThemeColor(themeSelector, 'foreground')
      const hoveredRow = paintOver(label, sidebar, HOVERED_ROW_OPACITY)
      const currentRow = paintOver(label, sidebar, CURRENT_ROW_OPACITY)

      // Act
      const labelOnRow = contrastRatio(label, hoveredRow)
      const rowOnSidebar = contrastRatio(hoveredRow, sidebar)
      const rowOnCurrentRow = contrastRatio(hoveredRow, currentRow)

      // Assert
      expect(labelOnRow).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      expect(rowOnSidebar).toBeGreaterThanOrEqual(1.07)
      expect(rowOnCurrentRow).toBeGreaterThanOrEqual(1.07)
    },
  )

  test.each(THEME_SELECTORS)(
    'the rows at rest are readable on the sidebar: %s',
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

  // Value: protects=the logo can be seen in every theme; fails_when=it gets a color close to the sidebar, as #1447e6 on the dark one (2.62:1); why_new=no test computed the logo; seam=none; no_claim=that the logo carries the color (sidebar-rows.spec.ts)
  test.each(THEME_SELECTORS)(
    'the logo can be seen on the sidebar: %s',
    (themeSelector) => {
      // Act
      const contrast = contrastRatio(
        readThemeColor(themeSelector, 'link'),
        readColumnColor(themeSelector),
      )

      // Assert
      expect(contrast).toBeGreaterThanOrEqual(AA_ICON_CONTRAST)
    },
  )
})
