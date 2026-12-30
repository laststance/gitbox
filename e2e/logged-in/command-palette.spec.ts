/**
 * Command Palette E2E Tests
 *
 * Tests for the Command Palette, opened with Cmd/Ctrl+K and from the row
 * "Search" of the sidebar.
 * Requires authentication (uses storageState from auth.setup.ts).
 *
 * Features tested:
 * - Open/close behavior (keyboard shortcut, Escape, backdrop click)
 * - Command filtering by search text
 * - Navigation via command selection
 * - No results state
 * - The row "Search" finds a repository and leads to its card (Issue #170)
 */

import { test, expect, type Locator, type Page } from '../fixtures/coverage'
import { BOARD_IDS, CARD_IDS } from '../helpers/db-query'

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
    const searchInput = page.getByPlaceholder('Find a repository or command')
    await expect(searchInput).toBeVisible()

    // Close with Escape
    await page.keyboard.press('Escape')

    // Backdrop should disappear
    await expect(backdrop).not.toBeVisible({ timeout: 5000 })
  })

  // Value: protects=a dialog keeps what is typed into it, whatever the hand on ⌘K does; fails_when=the palette opens over the dialog, which keeps the focus: the keys go into the field behind it, and Escape closes both; why_new=seen on 2026-12-31 over Rename Board (issue #492); seam=none; no_claim=a note, where ⌘K is Link (note-modal.spec.ts)
  test('⌘K leaves an open dialog alone, and answers once it is closed', async ({
    page,
  }) => {
    // Arrange
    await page.getByRole('button', { name: 'Board options' }).click()
    await page.getByRole('menuitem', { name: 'Board Settings' }).click()
    const dialog = page.getByRole('dialog', { name: 'Board Settings' })
    const name = dialog.getByRole('textbox').first()
    // The menu takes the focus once more as it leaves, and the dialog takes it
    // back with the text selected
    await expect(page.locator('[role="menu"]')).toHaveCount(0)
    await name.fill('Home')
    const palette = page.getByTestId('command-palette-backdrop')

    // Act
    await page.keyboard.press(`${MOD}+k`)
    await page.keyboard.type(' board')

    // Assert
    await expect(name).toHaveValue('Home board')
    await expect(palette).toHaveCount(0)

    // Act and assert
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.keyboard.press(`${MOD}+k`)
    await expect(palette).toBeVisible()
    await expect(
      page.getByPlaceholder('Find a repository or command'),
    ).toBeFocused()
  })

  test('should filter commands by search text', async ({ page }) => {
    // Open command palette
    await page.keyboard.press(`${MOD}+k`)

    const backdrop = page.getByTestId('command-palette-backdrop')
    await expect(backdrop).toBeVisible({ timeout: 5000 })

    // Type search query
    const searchInput = page.getByPlaceholder('Find a repository or command')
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
    const searchInput = page.getByPlaceholder('Find a repository or command')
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
    await expect(
      page.getByPlaceholder('Find a repository or command'),
    ).toBeFocused()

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
    const searchInput = page.getByPlaceholder('Find a repository or command')
    await searchInput.fill('xyznonexistent')

    // "No repositories or commands found" message should appear
    await expect(
      page.getByText('No repositories or commands found'),
    ).toBeVisible()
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

/** The row "Search" of the sidebar, open or as the rail. */
const findSearchRow = (page: Page): Locator =>
  page.locator('aside').getByRole('button', { name: 'Search', exact: true })

const findSearchField = (page: Page): Locator =>
  page.getByPlaceholder('Find a repository or command')

/** A card in the third column of the Test Board. */
const findSearchedCard = (page: Page): Locator =>
  page.locator(`[data-repo-card-id="${CARD_IDS.card2}"]`)

test.describe('The row "Search" of the sidebar', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  // Value: protects=who cannot find a repository on a full board gets to its card, from any page and as often as they ask; fails_when=the row opens nothing, the result leads to the board but not to the card, or a second search for the same card leaves the board where it was; why_new=no control on the page opened the search, and no E2E test covered it (#170); seam=none; no_claim=a repository that is on no board
  test('leads to the card of a repository, from the list of boards and a second time on its board', async ({
    page,
  }) => {
    // Arrange: a window too small to show the third column
    await page.setViewportSize({ width: 800, height: 500 })
    await page.goto('/boards')

    // Act
    await findSearchRow(page).click()
    await findSearchField(page).fill('another-repo')
    await expect(page.locator('[data-index="0"]')).toContainText(
      'testuser/another-repo',
    )
    await page.keyboard.press('Enter')

    // Assert
    await expect(page).toHaveURL(new RegExp(`/board/${BOARD_IDS.testBoard}$`))
    await expect(findSearchedCard(page)).toBeFocused()
    await expect(findSearchedCard(page)).toBeInViewport({ ratio: 0.9 })

    // Arrange: the user goes back to the first column
    const firstCard = page.locator(`[data-repo-card-id="${CARD_IDS.card3}"]`)
    await firstCard.focus()
    await firstCard.scrollIntoViewIfNeeded()
    await expect(findSearchedCard(page)).not.toBeInViewport({ ratio: 0.9 })

    // Act
    await findSearchRow(page).click()
    await findSearchField(page).fill('another-repo')
    await page.locator('[data-index="0"]').getByText('another-repo').click()

    // Assert
    await expect(findSearchedCard(page)).toBeFocused()
    await expect(findSearchedCard(page)).toBeInViewport({ ratio: 0.9 })
  })

  // Value: protects=the search opens by keyboard and leaves the keyboard where it was; fails_when=the row does not answer Enter, the field does not take the typing, or Escape drops the focus; why_new=see above; seam=none; no_claim=the other ways to close it, which the unit test walks through
  test('opens with Enter, takes what is typed at once, and Escape gives the focus back to the row', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const searchRow = findSearchRow(page)
    await searchRow.focus()

    // Act
    await page.keyboard.press('Enter')
    await expect(findSearchField(page)).toBeFocused()
    await page.keyboard.type('nowhere to be found')

    // Assert
    await expect(
      page.getByText('No repositories or commands found'),
    ).toBeVisible()

    // Act
    await page.keyboard.press('Escape')

    // Assert
    await expect(findSearchField(page)).toHaveCount(0)
    await expect(searchRow).toBeFocused()

    // Act: closed by mistake and opened again at once, while it fades out
    await page.keyboard.press('Enter')
    await expect(findSearchField(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await page.keyboard.press(`${MOD}+k`)
    await page.keyboard.type('gitbox')

    // Assert
    await expect(findSearchField(page)).toHaveValue('gitbox')
  })

  // Value: protects=a search that has no list to look in says so, and the commands go on working; fails_when=a lost request is told as "nothing found"; why_new=one sentence stood for both (#170); seam=the request is cut off on its way; no_claim=an answer that never comes
  test('says that the repositories could not be loaded, and still finds a command', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    await expect(findSearchRow(page)).toBeVisible()
    await page
      .context()
      .route('**/boards', async (route) =>
        route.request().headers()['next-action'] === undefined
          ? route.fallback()
          : route.abort('failed'),
      )

    // Act
    await findSearchRow(page).click()
    await findSearchField(page).fill('settings')

    // Assert
    await expect(
      page.getByText('Your repositories could not be loaded.'),
    ).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/settings$/)
  })

  test.describe('on a phone', () => {
    test.use({
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
    })

    // Value: protects=a phone has a way to the search, a way out of it without a key, and rows a finger can hit; fails_when=the rail has no row for it, only Escape closes it, the sidebar stays open on top of it, or the results are as low as with a mouse; why_new=nothing opened the palette without a keyboard (#170); seam=touch is emulated; no_claim=the keyboard of a real phone, which covers the lower half
    test('opens from the rail and from the opened sidebar, closes with a button, and leads to the card', async ({
      page,
    }) => {
      // Arrange
      await page.goto('/boards')

      // Act: from the rail, and out again
      await findSearchRow(page).tap()
      await expect(findSearchField(page)).toBeFocused()
      await expect(page.getByText('ESC', { exact: true })).toBeHidden()
      // Not the drawn box: the palette grows to its size as it opens
      expect(
        await page
          .getByText('Go to Boards')
          .locator('xpath=ancestor::button')
          .evaluate((row: HTMLElement) => row.offsetHeight),
      ).toBeGreaterThanOrEqual(44)
      await page.getByRole('button', { name: 'Close search' }).tap()

      // Assert
      await expect(findSearchField(page)).toHaveCount(0)
      await expect(findSearchRow(page)).toBeFocused()

      // Act: from the sidebar that lies over the page
      await page.getByRole('button', { name: 'Expand sidebar' }).tap()
      await expect(page.getByTestId('sidebar-backdrop')).toBeVisible()
      await findSearchRow(page).tap()

      // Assert: the sidebar is the rail again, and nothing scrolls sideways
      await expect(page.getByTestId('sidebar-backdrop')).toHaveCount(0)
      await expect(findSearchField(page)).toBeFocused()
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(0)

      // Act
      await findSearchField(page).fill('another-repo')
      const result = page.locator('[data-index="0"]')
      await expect(result).toContainText('testuser/another-repo')
      await result.tap()

      // Assert
      await expect(page).toHaveURL(new RegExp(`/board/${BOARD_IDS.testBoard}$`))
      await expect(findSearchedCard(page)).toBeFocused()
      await expect(findSearchedCard(page)).toBeInViewport({ ratio: 0.9 })
    })
  })
})
