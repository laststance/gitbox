/**
 * Command Palette E2E Tests
 *
 * Tests for the Command Palette feature accessed via Cmd/Ctrl+K on the Kanban board.
 * Requires authentication (uses storageState from auth.setup.ts).
 *
 * Features tested:
 * - Open/close behavior (keyboard shortcut, Escape, backdrop click)
 * - Command filtering by search text
 * - Navigation via command selection
 * - No results state
 */

import { test, expect } from '../fixtures/coverage'
import { BOARD_IDS } from '../helpers/db-query'

/** Platform-aware modifier key for keyboard shortcuts */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

test.describe('Command Palette (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  const BOARD_URL = `/board/${BOARD_IDS.testBoard}`

  test.beforeEach(async ({ page }) => {
    await page.goto(BOARD_URL)
    await page.waitForLoadState('networkidle')
  })

  test('should open command palette with Cmd+K and close with Escape', async ({
    page,
  }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    // Backdrop should be visible
    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Search input should be visible and focused
    const searchInput = page.getByPlaceholder('Search commands...')
    await expect(searchInput).toBeVisible()

    // Close with Escape
    await page.keyboard.press('Escape')

    // Backdrop should disappear
    await expect(backdrop).not.toBeVisible({ timeout: 5000 })
  })

  test('should filter commands by search text', async ({ page }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Type search query
    const searchInput = page.getByPlaceholder('Search commands...')
    await searchInput.fill('boards')

    // "Go to Boards" should be visible (unique to command palette)
    await expect(page.getByText('Go to Boards')).toBeVisible()

    // Unrelated command "Go to Settings" should be filtered out (unique to palette)
    await expect(page.getByText('Go to Settings')).not.toBeVisible()

    // Verify filtered command count: only "Go to Boards" should match "boards"
    const commandButtons = page.locator('[data-index]')
    await expect(commandButtons).toHaveCount(1)
  })

  test('should navigate to settings via command palette', async ({ page }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Type "settings" to filter
    const searchInput = page.getByPlaceholder('Search commands...')
    await searchInput.fill('settings')

    // Press Enter to select first match ("Go to Settings")
    await page.keyboard.press('Enter')

    // Should navigate to settings page
    await page.waitForURL('**/settings', { timeout: 10000 })
    expect(page.url()).toContain('/settings')
  })

  // Value: protects=the last command, Sign Out, is in view when the palette opens, on a laptop and on a phone; fails_when=the list is lower than its commands, as with 320px for 340px of them; why_new=the tests above find a command by name, also one that is cut off; seam=none; no_claim=a search that lists repositories too, which may scroll
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test(`shows every command without scrolling at ${viewport.width}x${viewport.height}, with room beside it`, async ({
      page,
    }) => {
      // Arrange
      await page.setViewportSize(viewport)

      // Act
      await page.keyboard.press(`${MOD}+k`)
      const palette = page.locator('[data-overlay]')
      const signOut = palette.getByRole('button', { name: 'Sign Out' })
      await expect(signOut).toBeInViewport({ ratio: 1 })

      // Assert: the list hides nothing, and the palette ends before the edges
      const hiddenHeightPx = await signOut.evaluate((button) => {
        const list = button.closest('.overflow-y-auto')!
        return list.scrollHeight - list.clientHeight
      })
      expect(hiddenHeightPx).toBe(0)
      await expect
        .poll(async () => {
          const box = (await palette.boundingBox())!
          return Math.round(Math.min(box.x, viewport.width - box.x - box.width))
        })
        .toBeGreaterThanOrEqual(16)
    })
  }

  // Value: protects=in a low window the palette ends on the screen and its list scrolls to the last command; fails_when=the list is as high as its commands whatever the window is; why_new=the height of the list depends on the window now; seam=none; no_claim=none beyond protects
  test('scrolls inside a low window, and the arrow keys bring the last command into view', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 1280, height: 400 })
    await page.keyboard.press(`${MOD}+k`)
    const palette = page.locator('[data-overlay]')
    await expect(page.getByPlaceholder('Search commands...')).toBeFocused()

    // Act: up from the first command leads to the last one
    await page.keyboard.press('ArrowUp')

    // Assert
    await expect(
      palette.getByRole('button', { name: 'Sign Out' }),
    ).toBeInViewport({ ratio: 1 })
    await expect
      .poll(async () => {
        const box = (await palette.boundingBox())!
        return box.y + box.height
      })
      .toBeLessThanOrEqual(400)
  })

  test('should show no results for nonsense query', async ({ page }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Type nonsense query
    const searchInput = page.getByPlaceholder('Search commands...')
    await searchInput.fill('xyznonexistent')

    // "No commands found" message should appear
    await expect(page.getByText('No commands found')).toBeVisible()
  })

  test('should close palette when clicking backdrop', async ({ page }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Click the backdrop to close
    await backdrop.click({ position: { x: 10, y: 10 } })

    // Backdrop should disappear
    await expect(backdrop).not.toBeVisible({ timeout: 5000 })
  })
})
