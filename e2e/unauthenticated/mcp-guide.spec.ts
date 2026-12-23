/**
 * MCP Server Guide E2E Tests
 *
 * The way from the landing page to `/docs/mcp`, and the widths at which a
 * link or a long command could get in the way. That the proxy lets a reader
 * without an account through is tested in
 * `src/tests/unit/proxy-signed-out-access.test.ts`: test mode skips the
 * sign-in check here.
 */

import { test, expect } from '../fixtures/coverage'

test.describe('MCP Server guide', () => {
  test('opens from the navigation of the landing page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    await page
      .getByRole('banner')
      .getByRole('link', { name: 'MCP Server' })
      .click()

    await expect(page).toHaveURL(/\/docs\/mcp$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'MCP Server' }),
    ).toBeVisible()
  })

  test('opens from the menu of the landing page on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('/')

    await page.getByRole('button', { name: 'Toggle menu' }).click()
    await page
      .getByRole('banner')
      .getByRole('link', { name: 'MCP Server' })
      .click()

    await expect(page).toHaveURL(/\/docs\/mcp$/)
  })

  // 768px is the narrowest width with the links in a row, 1024px the
  // narrowest with the links centered on the page
  for (const width of [768, 1023, 1024]) {
    test(`leaves the sign-in button of the landing page free at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      const banner = page.getByRole('banner')
      const lastLink = banner.getByRole('link', { name: 'GitHub' })
      const firstLink = banner.getByRole('link', { name: 'Features' })
      await expect(lastLink).toBeVisible()

      const lastLinkBox = await lastLink.boundingBox()
      const firstLinkBox = await firstLink.boundingBox()
      const buttonBox = await banner
        .getByRole('button', { name: 'Sign in with GitHub' })
        .boundingBox()
      const logoBox = await banner
        .getByText('GitBox', { exact: true })
        .boundingBox()

      expect(lastLinkBox!.x + lastLinkBox!.width).toBeLessThan(buttonBox!.x)
      expect(firstLinkBox!.x).toBeGreaterThan(logoBox!.x + logoBox!.width)
    })
  }

  test('scrolls a long command inside its box on a phone, not the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('/docs/mcp')
    const command = page.getByRole('region', { name: 'Connect command' })
    await expect(command).toBeVisible()

    const commandOverflow = await command.evaluate(
      (box) => box.scrollWidth - box.clientWidth,
    )
    const pageOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )

    expect(commandOverflow).toBeGreaterThan(0)
    expect(pageOverflow).toBe(0)
  })
})
