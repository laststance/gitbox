/**
 * Text Pages E2E Tests
 *
 * The privacy policy, the terms and the MCP guide are the pages with long
 * text. Only a browser breaks it into lines, so this test counts them.
 *
 * @see DESIGN.md, "Layout"
 */

import { expect, test } from '../fixtures/coverage'

// Value: protects=long text can be read: the eye finds the next line; fails_when=a page lets its text run over the whole width again (98 to 100 characters); why_new=issue #485; seam=none; no_claim=the commands and the tables of the guide, and a phone
for (const url of ['/privacy', '/terms', '/docs/mcp']) {
  test(`no line of ${url} has more than 80 characters at 1280px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const longestLine = await page
      .getByRole('main')
      .locator('p, li:not(:has(p))')
      .evaluateAll((texts) => {
        const range = document.createRange()
        const lengths = texts.flatMap((text) => {
          const charactersByLine = new Map<number, number>()
          const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
          for (
            let node = walker.nextNode();
            node !== null;
            node = walker.nextNode()
          ) {
            for (let at = 0; at < (node.nodeValue ?? '').length; at++) {
              range.setStart(node, at)
              range.setEnd(node, at + 1)
              const { bottom, width } = range.getBoundingClientRect()
              // A space at the end of a line has no width
              if (width === 0) continue
              // The letters of one line may differ by a few pixels
              const line = Math.round(bottom / 6)
              charactersByLine.set(line, (charactersByLine.get(line) ?? 0) + 1)
            }
          }
          return [...charactersByLine.values()]
        })
        return Math.max(...lengths)
      })

    // More than a word: the text was found and measured
    expect(longestLine).toBeGreaterThan(40)
    expect(longestLine).toBeLessThanOrEqual(80)
  })
}
