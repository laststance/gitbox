/**
 * Keyboard Shortcuts E2E Tests
 *
 * Tests for keyboard shortcuts on the Kanban board (/board/[id])
 * Requires authentication (uses storageState from auth.setup.ts)
 *
 * Features tested:
 * - ? key toggles shortcuts help dialog
 * - Escape closes shortcuts help dialog
 * - ? key disabled when focused on input/textarea elements
 * - . key opens overflow menu on focused card
 * - Enter key opens NoteModal on focused card
 */

import { test, expect } from '../fixtures/coverage'
import { openTestBoard } from '../helpers/board-at-rest'
import { CARD_IDS } from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

test.describe('Keyboard Shortcuts (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async ({ page }) => {
    await openTestBoard(page)

    // Wait for board content to fully render
    const card = page.locator('[data-testid^="repo-card-"]').first()
    await expect(card).toBeVisible({ timeout: 10000 })

    // Dismiss any open modals and ensure keyboard focus is on the page
    await page.keyboard.press('Escape')
  })

  test('should open shortcuts help dialog with ? key', async ({ page }) => {
    // Press ? key to open shortcuts help
    await page.keyboard.press('?')

    // Shortcuts help modal should be visible
    const modal = page.locator('[data-testid="shortcuts-help-modal"]')
    await expect(modal).toBeVisible({ timeout: 10000 })

    // Should display "Keyboard Shortcuts" heading
    const heading = modal.getByRole('heading', {
      name: /keyboard shortcuts/i,
    })
    await expect(heading).toBeVisible()
  })

  // Value: protects=what a key does can be read on a phone; fails_when=the icons and the keys take the room of the words again, which then run over three lines; why_new=issue #487; seam=none; no_claim=a phone narrower than 375px
  test('no shortcut takes more than two lines at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await page.keyboard.press('?')
    const modal = page.getByTestId('shortcuts-help-modal')
    await expect(modal).toBeVisible()

    const linesOfWords = await modal
      .locator('td:last-child')
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const words = document.createRange()
          words.selectNodeContents(cell)
          return new Set(
            [...words.getClientRects()].map(({ top }) => Math.round(top)),
          ).size
        }),
      )

    expect(linesOfWords.length).toBeGreaterThan(5)
    expect(Math.min(...linesOfWords)).toBeGreaterThanOrEqual(1)
    expect(Math.max(...linesOfWords)).toBeLessThanOrEqual(2)
  })

  test('should close shortcuts help dialog with ? or Escape', async ({
    page,
  }) => {
    const modal = page.locator('[data-testid="shortcuts-help-modal"]')

    // Open with ?
    await page.keyboard.press('?')
    await expect(modal).toBeVisible({ timeout: 10000 })

    // Close with Escape
    await page.keyboard.press('Escape')
    await expect(modal).not.toBeVisible({ timeout: 5000 })

    // Open again with ?
    await page.keyboard.press('?')
    await expect(modal).toBeVisible({ timeout: 10000 })

    // Close with ? (toggle off)
    await page.keyboard.press('?')
    await expect(modal).not.toBeVisible({ timeout: 5000 })
  })

  // Value: protects=G B, G S and N work in a browser, on the page they were pressed on; fails_when=nothing listens, or the board takes the key; why_new=the palette and the help name these keys and nothing listened for them; seam=none; no_claim=fields and dialogs (CommandPalette.test.tsx)
  for (const { keys, path } of [
    { keys: ['g', 'b'], path: /\/boards$/ },
    { keys: ['g', 's'], path: /\/settings$/ },
    { keys: ['n'], path: /\/boards\/new$/ },
  ]) {
    test(`${keys.join(' then ')} leads to ${path.source}`, async ({ page }) => {
      for (const key of keys) await page.keyboard.press(key)

      await expect(page).toHaveURL(path)
    })
  }

  test('should NOT trigger ? shortcut when input is focused', async ({
    page,
  }) => {
    // Wait for cards to load
    const card = page.locator('[data-testid^="repo-card-"]').first()
    await expect(card).toBeVisible({ timeout: 10000 })

    // Dismiss any open modals first
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog'))
      .not.toBeVisible({ timeout: 5000 })
      .catch(() => {})

    // Focus on an input element (Board Settings dialog has a textbox)
    await openBoardSettings(page)

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })

    // Focus the Board name input
    const input = dialog.getByRole('textbox', { name: 'Board name' })
    await input.focus()
    await expect(input).toBeFocused()

    // Press ? while input is focused — should type into the input, not trigger shortcut
    await page.keyboard.press('?')

    // Close the settings dialog first to check shortcuts modal is NOT there
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible({ timeout: 5000 })

    // Shortcuts help modal should NOT be visible
    const shortcutsModal = page.locator('[data-testid="shortcuts-help-modal"]')
    await expect(shortcutsModal).not.toBeVisible()
  })

  test('should open overflow menu with . key on focused card', async ({
    page,
  }) => {
    // Wait for cards to load
    const card = page.locator('[data-testid^="repo-card-"]').first()
    await expect(card).toBeVisible({ timeout: 10000 })

    // Focus the card (the inner Card element has tabIndex)
    const focusableCard = card.locator('[tabindex="0"]').first()
    await focusableCard.focus()

    // Press . to open overflow menu
    await page.keyboard.press('.')

    // Verify overflow menu (dropdown with role="menu") appears
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible({ timeout: 5000 })
  })

  // Value: protects=Tab reaches a card once, on the element that opens the note; fails_when=the drag handle is its own stop, so Tab lands on the card twice; why_new=the shortcut tests focus the card directly and never press Tab; seam=none; no_claim=where Shift+Tab lands before the card
  test('reaches a card in one Tab and not on its drag handle', async ({
    page,
  }) => {
    // Arrange
    const card = page.locator(`[data-repo-card-id="${CARD_IDS.card1}"]`)
    const handle = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    await card.focus()
    await expect(card).toBeFocused()

    // Act
    await page.keyboard.press('Shift+Tab')

    // Assert: the handle is not the stop before the card
    await expect(handle).not.toBeFocused()
    await expect(handle).toHaveAttribute('tabindex', '-1')
    await page.keyboard.press('Tab')
    await expect(card).toBeFocused()
  })

  test('should open NoteModal with Enter key on focused card', async ({
    page,
  }) => {
    // Wait for cards to load
    const card = page.locator('[data-testid^="repo-card-"]').first()
    await expect(card).toBeVisible({ timeout: 10000 })

    // Focus the card (the inner Card element has tabIndex)
    const focusableCard = card.locator('[tabindex="0"]').first()
    await focusableCard.focus()

    // Press Enter to open NoteModal
    await page.keyboard.press('Enter')

    // NoteModal dialog should appear
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 5000 })

    // Should have "Project Note" heading
    const heading = dialog.getByRole('heading', { name: /project note/i })
    await expect(heading).toBeVisible()
  })
})
