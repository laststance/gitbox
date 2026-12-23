/**
 * Page Title E2E Tests - Unauthenticated Pages
 *
 * Verifies that page titles follow the correct format:
 * - Template: "{PageTitle} | GitBox"
 * - No duplicate "GitBox" in titles
 */

import { test, expect } from '../fixtures/coverage'

test.describe('Page Titles (Unauthenticated)', () => {
  test('login page title should be "Login | GitBox"', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveTitle('Login | GitBox')
  })

  test('privacy policy page title should be "Privacy Policy | GitBox"', async ({
    page,
  }) => {
    await page.goto('/privacy')
    await expect(page).toHaveTitle('Privacy Policy | GitBox')
  })

  test('terms of use page title should be "Terms of Use | GitBox"', async ({
    page,
  }) => {
    await page.goto('/terms')
    await expect(page).toHaveTitle('Terms of Use | GitBox')
  })

  test('MCP Server guide title should be "MCP Server | GitBox"', async ({
    page,
  }) => {
    await page.goto('/docs/mcp')
    await expect(page).toHaveTitle('MCP Server | GitBox')
  })

  test('landing page title should be default', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle('GitBox - GitHub Repository Manager')
  })

  test('no page should have duplicate GitBox in title', async ({ page }) => {
    const publicPages = ['/login', '/privacy', '/terms', '/docs/mcp']

    for (const path of publicPages) {
      await page.goto(path)
      // Wait for streamed metadata rather than inspecting a transient empty title.
      await expect
        .poll(
          async () => ((await page.title()).match(/GitBox/gi) ?? []).length,
          { message: `${path} must include GitBox exactly once` },
        )
        .toBe(1)
    }
  })
})
