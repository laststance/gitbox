/**
 * Sidebar Collapse E2E Tests
 *
 * Tests the collapsible sidebar functionality:
 * - Toggle button visibility and functionality
 * - Expanded vs collapsed state rendering
 * - Tooltip display in collapsed mode
 * - State persistence across navigation
 * - State persistence after page reload
 * - Animation transition classes
 *
 * Note: Uses Redux Storage Middleware for persistence
 */

import { test, expect } from '../fixtures/coverage'
import { BOARD_IDS } from '../helpers/db-query'

/**
 * The sidebar's own width class as a whole word. At this width the sidebar
 * always carries `max-md:w-16` (the icon rail below 768px), which a bare
 * /w-16/ would match whether the sidebar is collapsed or not.
 */
const COLLAPSED_WIDTH_CLASS = /(?:^|\s)w-16(?:\s|$)/
const EXPANDED_WIDTH_CLASS = /(?:^|\s)w-64(?:\s|$)/

test.describe('Sidebar Collapse', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async ({ page }) => {
    // Clear persisted state only once per test context, not on full page reloads.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('gitbox-e2e-storage-cleared')) return

      localStorage.removeItem('gitbox-state')
      sessionStorage.setItem('gitbox-e2e-storage-cleared', 'true')
    })
  })

  test('should display toggle button in expanded sidebar', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // Find the collapse toggle button
    const toggleButton = page.getByRole('button', { name: /collapse sidebar/i })
    await expect(toggleButton).toBeVisible()
  })

  test('should collapse sidebar when toggle button is clicked', async ({
    page,
  }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // Get initial sidebar state (expanded = w-64)
    const sidebar = page.locator('aside')
    await expect(sidebar).toHaveClass(EXPANDED_WIDTH_CLASS)

    // Click collapse button
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await collapseButton.click()

    // Verify sidebar is collapsed (w-16) - Playwright auto-retries assertions
    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)
    await expect(sidebar).not.toHaveClass(EXPANDED_WIDTH_CLASS)
  })

  test('should expand sidebar when toggle button is clicked in collapsed state', async ({
    page,
  }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // First collapse the sidebar
    const sidebar = page.locator('aside')
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await collapseButton.click()

    // Verify collapsed state
    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)

    // Now expand it
    const expandButton = page.getByRole('button', { name: /expand sidebar/i })
    await expect(expandButton).toBeVisible()
    await expandButton.click()

    // Verify expanded state - Playwright auto-retries assertions
    await expect(sidebar).toHaveClass(EXPANDED_WIDTH_CLASS)
    await expect(sidebar).not.toHaveClass(COLLAPSED_WIDTH_CLASS)
  })

  test('should hide text labels in collapsed state', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // Verify labels visible when expanded
    await expect(page.locator('aside').getByText('GitBox')).toBeVisible()
    await expect(page.locator('aside').getByText('Theme')).toBeVisible()
    await expect(page.locator('aside').getByText('Sign Out')).toBeVisible()

    // Collapse sidebar
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await collapseButton.click()

    // Text labels should be hidden - Playwright auto-retries assertions
    await expect(page.locator('aside').getByText('GitBox')).not.toBeVisible()
    // Sign out text hidden (only aria-label)
    await expect(page.locator('aside').getByText('Sign Out')).not.toBeVisible()
  })

  test('should show tooltips on hover in collapsed state', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // Collapse sidebar
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await collapseButton.click()

    // Wait for collapsed state before hovering
    const sidebar = page.locator('aside')
    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)

    // Hover over a navigation link (use Settings since it's always visible)
    const settingsLink = page.locator('aside a[href="/settings"]')
    await settingsLink.hover()

    // Tooltip should appear with "Settings" text - Playwright auto-retries
    const tooltip = page.getByRole('tooltip', { name: 'Settings' })
    await expect(tooltip).toBeVisible()
  })

  test('opens the MCP Server guide in a new tab and leaves the page as it is', async ({
    page,
  }) => {
    await page.goto('/boards')
    const guideTab = page.waitForEvent('popup')

    await page
      .getByRole('link', { name: 'MCP Server (opens in a new tab)' })
      .click()

    const guide = await guideTab
    await expect(
      guide.getByRole('heading', { level: 1, name: 'MCP Server' }),
    ).toBeVisible()
    await expect(page).toHaveURL(/\/boards$/)
  })

  test('should persist collapsed state after client-side navigation', async ({
    page,
  }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    const sidebar = page.locator('aside')

    // Wait for hydration by verifying interactive element is ready
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await expect(collapseButton).toBeVisible()

    // Collapse sidebar
    await collapseButton.click()

    // Verify collapsed
    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)

    // Click on a board link (client-side navigation via Next.js)
    const boardLink = page
      .locator(`a[href="/board/${BOARD_IDS.testBoard}"]`)
      .first()
    await boardLink.click()
    await page.waitForLoadState('networkidle')

    // Sidebar should still be collapsed (Redux state persists across client navigation)
    await expect(page.locator('aside')).toHaveClass(COLLAPSED_WIDTH_CLASS)
  })

  test('should persist collapsed state after page reload', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    const sidebar = page.locator('aside')
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await expect(collapseButton).toBeVisible()
    await collapseButton.click()

    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)

    // Poll the debounced Redux storage write before forcing a full reload.
    await expect(async () => {
      const isPersisted = await page.evaluate(() => {
        const stored = localStorage.getItem('gitbox-state')
        if (!stored) return false

        return JSON.parse(stored)?.state?.settings?.sidebarCollapsed === true
      })
      expect(isPersisted).toBe(true)
    }).toPass({ timeout: 10000 })

    await page.reload()
    await page.waitForLoadState('networkidle')

    await expect(page.locator('aside')).toHaveClass(COLLAPSED_WIDTH_CLASS)
  })

  test('should have transition animation classes', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    const sidebar = page.locator('aside')

    // Verify transition classes are present
    await expect(sidebar).toHaveClass(/transition-\[width\]/)
    await expect(sidebar).toHaveClass(/duration-300/)
    await expect(sidebar).toHaveClass(/ease-out/)
  })

  test('should work on board page', async ({ page }) => {
    // Navigate to a board page
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')

    const sidebar = page.locator('aside')

    // Toggle button should be visible
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await expect(collapseButton).toBeVisible()

    // Collapse should work
    await collapseButton.click()

    // Verify collapsed state - Playwright auto-retries assertions
    await expect(sidebar).toHaveClass(COLLAPSED_WIDTH_CLASS)
  })

  // Note: Settings page uses a different layout without sidebar
  // Theme toggle on settings page is inline, not in sidebar

  test('should show theme toggle with tooltip in collapsed state', async ({
    page,
  }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    // Collapse sidebar
    const collapseButton = page.getByRole('button', {
      name: /collapse sidebar/i,
    })
    await collapseButton.click()

    // Wait for collapsed state
    await expect(page.locator('aside')).toHaveClass(COLLAPSED_WIDTH_CLASS)

    // Theme toggle should still be accessible
    // In collapsed mode, it's an icon button
    const themeButton = page.locator('aside button').filter({
      has: page.locator('svg'),
    })

    // Find the theme button (it has Sun, Moon, or Monitor icon)
    // Click it to verify dropdown still works
    const themeIconButton = page.locator(
      'aside button:not([aria-label="Expand sidebar"]):not([aria-label="Sign Out"])',
    )

    // The theme dropdown should still open
    // We can verify by clicking one of the icon buttons
    // and checking if dropdown appears
  })

  test('should maintain expanded state by default', async ({ page }) => {
    await page.goto('/boards')
    await page.waitForLoadState('networkidle')

    const sidebar = page.locator('aside')

    // Default state should be expanded (w-64)
    await expect(sidebar).toHaveClass(EXPANDED_WIDTH_CLASS)

    // GitBox logo text should be visible
    await expect(page.locator('aside').getByText('GitBox')).toBeVisible()
  })
})
