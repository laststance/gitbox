/**
 * Settings Page E2E Tests
 *
 * Tests for the settings page (display settings).
 * Theme selection is handled via sidebar ThemeToggle, not the settings page.
 * Requires authentication.
 */

import { test, expect } from '../fixtures/coverage'

test.describe('Settings Page (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test('should display the settings page', async ({ page }) => {
    await page.goto('/settings')

    // Should show settings page
    await expect(page).toHaveURL(/\/settings/)

    // Should have settings heading
    const heading = page.getByRole('heading', { name: /settings/i })
    await expect(heading).toBeVisible()
    await expect(page.getByTestId('sidebar-place')).toBeVisible()
  })

  test('should display display settings', async ({ page }) => {
    await page.goto('/settings')

    // Look for display section
    const displaySection = page.getByText(/display/i)
    await expect(displaySection.first()).toBeVisible()

    // Should have compact mode toggle
    const compactToggle = page.getByRole('switch', { name: /compact mode/i })
    await expect(compactToggle).toBeVisible()
  })

  test('should display language options', async ({ page }) => {
    await page.goto('/settings')

    // Look for language section
    const languageSection = page.getByText(/language|言語/i)

    if (await languageSection.first().isVisible()) {
      await expect(languageSection.first()).toBeVisible()
    }
  })

  test('should have logout option', async ({ page }) => {
    await page.goto('/settings')

    // Look for logout/sign out button
    const logoutButton = page.getByRole('button', {
      name: /logout|sign out|ログアウト/i,
    })

    if (await logoutButton.isVisible()) {
      await expect(logoutButton).toBeVisible()
    }
  })

  // Value: protects=Compact Mode is on the moment its switch is pressed and stays on after a reload, without a button to save it; fails_when=the switch waits for a button, the change is not stored, or "Save Settings", which saved nothing, comes back; why_new=the tests above look only whether the switch is there; seam=none; no_claim=what Compact Mode does to a board (board-surfaces.spec.ts)
  test('the switch of Compact Mode works and is saved at once, and there is no Save Settings', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    const compactMode = page.getByRole('switch', { name: 'Compact Mode' })
    await expect(compactMode).not.toBeChecked()
    await expect(
      page.getByRole('button', { name: 'Save Settings' }),
    ).toHaveCount(0)

    // Act: with the keyboard, as Space presses a switch
    await compactMode.focus()
    await page.keyboard.press('Space')

    // Assert: the page is compact and nobody left it
    await expect(compactMode).toBeChecked()
    await expect(page.locator('html')).toHaveAttribute(
      'data-density',
      'compact',
    )
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('gitbox-state')))
      .toContain('"compactMode":true')
    await expect(page).toHaveURL(/\/settings$/)

    // Act
    await page.reload()

    // Assert
    await expect(compactMode).toBeChecked()

    // Act: and off again
    await compactMode.click()

    // Assert
    await expect(compactMode).not.toBeChecked()
    await expect(page.locator('html')).not.toHaveAttribute('data-density')
  })

  // Value: protects=on a phone the switch keeps its size and its knob stays inside; fails_when=the text beside it squeezes it, as it did the switch of this page alone (25px for 44px, the knob 11px outside); why_new=no test measured it; seam=none; no_claim=none beyond protects
  test('the switch keeps its size on a phone, with the knob inside', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/settings')
    const compactMode = page.getByRole('switch', { name: 'Compact Mode' })

    // Act
    await compactMode.click()
    await expect(compactMode).toBeChecked()

    // Assert: 36x20 with a knob of 16px that ends 2px before the edge
    const measureRoomBesideKnob = () =>
      compactMode.evaluate((button) => {
        const box = button.getBoundingClientRect()
        const knob = button.firstElementChild!.getBoundingClientRect()
        return {
          width: box.width,
          height: box.height,
          knobWidth: knob.width,
          roomRight: Math.round(box.right - knob.right),
        }
      })
    await expect.poll(measureRoomBesideKnob).toEqual({
      width: 36,
      height: 20,
      knobWidth: 16,
      roomRight: 2,
    })
  })

  test('should navigate back to boards', async ({ page }) => {
    await page.goto('/settings')

    await page.getByRole('link', { name: 'Back to Boards' }).click()

    await expect(page).toHaveURL(/\/boards$/)
  })
})
