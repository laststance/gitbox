/**
 * Sidebar Rows E2E Tests (Issue #369)
 *
 * Every row of the sidebar stands on the same lines, the row of the page the
 * user is on is marked, also on a board and on the account page, the logo
 * leads to the boards, and the colors are those of the theme.
 *
 * The unit tests read class names. Only a browser lays the rows out and
 * resolves the colors, so these tests measure both.
 *
 * @see src/tests/unit/components/Sidebar/Sidebar.test.tsx
 * @see src/tests/unit/styles/sidebar-label-contrast.test.ts
 */

import { expect, test, type Page } from '../fixtures/coverage'
import { BOARD_IDS } from '../helpers/db-query'

/** What a row of the sidebar looks like, in whole pixels. */
interface MeasuredRow {
  name: string
  iconMiddlePx: number
  /** `null` in the rail, which shows no text. */
  textStartPx: number | null
  fontSize: string
  corner: string
  heightPx: number
}

/**
 * Measures the thirteen rows of the sidebar, from Search to Sign Out.
 * @param page - A page with the sidebar.
 */
function measureRows(page: Page): Promise<MeasuredRow[]> {
  return page.locator('aside').evaluate((aside) =>
    Array.from(
      aside.querySelectorAll(
        'nav a, nav button, nav ~ div a, nav ~ div button',
      ),
      (row) => {
        const icon = row.querySelector('svg, img')!.getBoundingClientRect()
        const label = row.querySelector(':scope > span:not(:has(svg))')
        const text = document.createRange()
        if (label) text.selectNodeContents(label)
        const style = getComputedStyle(row)
        return {
          name: label?.textContent ?? row.getAttribute('aria-label') ?? '',
          iconMiddlePx: Math.round(icon.x + icon.width / 2),
          textStartPx: label
            ? Math.round(text.getBoundingClientRect().x)
            : null,
          fontSize: style.fontSize,
          corner: style.borderRadius,
          heightPx: Math.round(row.getBoundingClientRect().height),
        }
      },
    ),
  )
}

test.describe('Sidebar rows', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  // Value: protects=the sidebar reads as one list, open and as the rail, and no icon moves sideways when it opens; fails_when=a row gets a text size, a corner or an indent of its own, as Theme, Sign Out, the boards and the account had; why_new=no test measured the rows; seam=none; no_claim=the rows on a touch screen, which are 44px high
  test('stand on the same two lines, with one text size and one corner, and the icons stay in place in the rail', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const collapseButton = page.getByRole('button', {
      name: 'Collapse sidebar',
    })
    await expect(collapseButton).toBeVisible()

    // Act
    const openRows = await measureRows(page)
    const logoName = await page
      .locator('aside')
      .getByText('GitBox')
      .boundingBox()
    await collapseButton.click()
    await expect(
      page.getByRole('button', { name: 'Expand sidebar' }),
    ).toBeVisible()
    const railRows = await measureRows(page)

    // Assert
    expect(openRows.map(({ name }) => name).slice(0, 11)).toEqual([
      'Search',
      'Repository Inbox',
      'Focus Board',
      'Project Cockpit',
      'Vigil',
      'Boards',
      'Favorites',
      'Settings',
      'Shortcuts',
      'MCP Server',
      'Theme',
    ])
    expect(openRows).toHaveLength(13)
    expect(openRows[12]!.name).toBe('Sign Out')
    for (const row of openRows) {
      expect(row).toEqual({
        name: row.name,
        iconMiddlePx: 32,
        textStartPx: 52,
        fontSize: '14px',
        corner: '8px',
        heightPx: 36,
      })
    }
    expect(Math.round(logoName!.x)).toBe(52)
    expect(railRows).toHaveLength(13)
    for (const row of railRows) {
      expect(row).toMatchObject({
        iconMiddlePx: 32,
        textStartPx: null,
        corner: '8px',
        heightPx: 36,
      })
    }
  })

  // Value: protects=who opened a board or the account page sees where they are; fails_when=these pages mark no row again; why_new=the unit test mocks the path; seam=none; no_claim=the other pages, which that test walks through
  for (const { pageName, url, row, ariaCurrent } of [
    {
      pageName: 'a board',
      url: `/board/${BOARD_IDS.testBoard}`,
      row: 'a[href="/boards"]',
      ariaCurrent: 'true',
    },
    {
      pageName: 'the account page',
      url: '/account',
      row: 'a[href="/account"]',
      ariaCurrent: 'page',
    },
  ]) {
    test(`${pageName} marks its row of the sidebar, and no other`, async ({
      page,
    }) => {
      // Act
      await page.goto(url)
      const marked = page.locator('aside [aria-current]')

      // Assert: the fill is there, not only the attribute
      await expect(marked).toHaveCount(1)
      await expect(page.locator(`aside ${row}[aria-current]`)).toHaveAttribute(
        'aria-current',
        ariaCurrent,
      )
      await expect(marked).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    })
  }

  // Value: protects=the logo is a way back to the boards, with the mouse and the keyboard, open and as the rail; fails_when=the logo is a picture again; why_new=it was one; seam=none; no_claim=none beyond protects
  test('the logo opens the boards from a board, by mouse and in the rail by keyboard', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const logo = page.locator('aside').getByRole('link', { name: 'GitBox' })

    // Act
    await logo.click()

    // Assert
    await expect(page).toHaveURL(/\/boards$/)

    // Arrange: the rail shows the mark alone
    await page.goto('/settings')
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(page.locator('aside').getByText('GitBox')).toHaveCount(0)

    // Act
    await logo.focus()
    await page.keyboard.press('Enter')

    // Assert
    await expect(page).toHaveURL(/\/boards$/)
  })

  // Value: protects=the sidebar has the colors of the theme that was chosen: the fill of a column, the logo in the link color; fails_when=the sidebar tokens are written as fixed colors again, or sit on an element that does not see those of the theme; why_new=the unit test reads the CSS text and cannot resolve it; seam=none; no_claim=the contrast, computed for every theme in sidebar-label-contrast.test.ts
  for (const themeName of ['Rose', 'Plum']) {
    test(`takes the colors of the theme ${themeName}`, async ({ page }) => {
      // Arrange
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      const sidebar = page.locator('aside')
      const readFill = (selector: string): Promise<string> =>
        page
          .locator(selector)
          .first()
          .evaluate((element) => getComputedStyle(element).backgroundColor)
      const systemFill = await readFill('aside')

      // Act
      await sidebar.getByRole('button', { name: /^Theme/ }).click()
      await page.getByRole('menuitem', { name: themeName }).click()
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        themeName.toLowerCase(),
      )

      // Assert
      await expect.poll(() => readFill('aside')).not.toBe(systemFill)
      expect(await readFill('aside')).toBe(await readFill('main .bg-column'))
      const { logoColor, linkColor } = await sidebar.evaluate((aside) => {
        const probe = document.createElement('span')
        probe.style.color = 'var(--link)'
        aside.append(probe)
        const colors = {
          logoColor: getComputedStyle(aside.querySelector('svg')!).color,
          linkColor: getComputedStyle(probe).color,
        }
        probe.remove()
        return colors
      })
      expect(logoColor).toBe(linkColor)
    })
  }

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    // Value: protects=the logo of the sidebar that lies over a page leads to the boards and does not leave the sidebar on top of them; fails_when=the link forgets to close the sidebar; why_new=the test of the opened sidebar presses Favorites; seam=none; no_claim=none beyond protects
    test('the logo of the opened sidebar opens the boards and closes the sidebar', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/boards/favorites')
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      await expect(page.getByTestId('sidebar-backdrop')).toBeVisible()

      // Act
      await page.locator('aside').getByRole('link', { name: 'GitBox' }).click()

      // Assert
      await expect(page).toHaveURL(/\/boards$/)
      await expect(page.getByTestId('sidebar-backdrop')).toHaveCount(0)
    })
  })
})
