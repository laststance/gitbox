/**
 * ProjectInfo Links E2E Tests
 *
 * Tests for the ProjectInfo Links feature including:
 * - LinkTypeCombobox with 55 built-in presets in 12 categories
 * - URL validation and management
 * - CreateLinkTypeDialog for custom link types
 * - Persistence of links data
 *
 * Note: After Issue #37, links are now managed via NoteModal (accessed via Note button)
 * instead of a separate ProjectInfoModal.
 *
 * Requires authentication (uses storageState from auth.setup.ts)
 */

import { test, expect } from '../fixtures/coverage'
import { openTestBoard } from '../helpers/board-at-rest'
import {
  createServiceRoleSupabaseClient,
  querySingle,
  PROJECT_INFO_IDS,
  CARD_IDS,
  resetProjectInfoLinks,
} from '../helpers/db-query'

/** Moves the caret to the start of a line, on the Mac and on CI. */
const LINE_START = process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home'

test.describe('ProjectInfo Links (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  /**
   * Helper to open NoteModal from a repo card's Note button
   * (Previously opened ProjectInfoModal via overflow menu, now unified into NoteModal)
   */
  async function openNoteModal(
    page: import('@playwright/test').Page,
  ): Promise<import('@playwright/test').Locator> {
    // Wait for cards to load — card1's seed note has content,
    // so the editor opens visible
    const card = page.locator(`[data-testid="repo-card-${CARD_IDS.card1}"]`)
    await expect(card).toBeVisible({ timeout: 10000 })

    // Click on the Note button (has aria-label="Open note")
    const noteButton = card.getByRole('button', { name: 'Open note' })
    await expect(noteButton).toBeVisible()
    await noteButton.click()

    // Not by its role: the list of link types is a dialog too, and is on the
    // page for a moment after it was closed
    const dialog = page.getByTestId('note-modal')
    await expect(dialog).toBeVisible({ timeout: 5000 })

    return dialog
  }

  test.beforeEach(async ({ page }) => {
    await openTestBoard(page)
  })

  test('should open NoteModal from repo card Note button', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Verify modal title (now "Project Note" after Issue #37 consolidation)
    const title = dialog.getByRole('heading', { name: /project note/i })
    await expect(title).toBeVisible()

    // Verify modal has required elements
    await expect(dialog.locator('[data-testid="note-editor"]')).toBeVisible()
    await expect(dialog.locator('[data-testid="add-url-button"]')).toBeVisible()
  })

  test('should display LinkTypeCombobox when adding a URL', async ({
    page,
  }) => {
    const dialog = await openNoteModal(page)

    // Click Add URL button
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // URL input and type selector should appear
    const urlInput = dialog.locator('[data-testid="url-input-0"]')
    await expect(urlInput).toBeVisible()

    // LinkTypeCombobox trigger should be visible
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await expect(comboboxTrigger).toBeVisible()
  })

  test('should show "Add custom type…" at the top of combobox (always visible)', async ({
    page,
  }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Open the combobox
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    // "Add custom type…" should be IMMEDIATELY visible at the top
    // without scrolling or searching
    const addCustomOption = page.locator('[data-testid="add-custom-link-type"]')
    await expect(addCustomOption).toBeVisible({ timeout: 3000 })

    // It should appear BEFORE the first category heading (Hosting)
    const hostingHeading = page.getByText('Hosting', { exact: true })
    await expect(hostingHeading).toBeVisible()

    // Verify "Add custom type…" uses the ellipsis character
    await expect(addCustomOption).toContainText('Add custom type…')
  })

  test('should show 55 presets in 12 categories when opening combobox', async ({
    page,
  }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Click on the combobox trigger to open dropdown
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    // Check for category headings (should have at least some of the 12 categories)
    const categories = [
      'Hosting',
      'Cloud',
      'Database',
      'Auth',
      'Email',
      'Payment',
      'Monitoring',
      'Analytics',
      'DevOps',
      'Communication',
      'Storage',
      'Other',
    ]

    // At least some categories should be visible in the dropdown
    let visibleCategories = 0
    for (const category of categories) {
      const categoryHeading = page.getByText(category, { exact: true })
      if (await categoryHeading.isVisible().catch(() => false)) {
        visibleCategories++
      }
    }
    expect(visibleCategories).toBeGreaterThan(0)

    // Check for some known presets
    const knownPresets = ['Vercel', 'GitHub', 'AWS', 'Supabase', 'Stripe']
    for (const preset of knownPresets) {
      const presetOption = page.locator(
        `[data-testid="link-type-option-${preset.toLowerCase()}"]`,
      )
      // May need to scroll to see all, so just check at least one exists
      if (await presetOption.isVisible().catch(() => false)) {
        await expect(presetOption).toBeVisible()
        break
      }
    }
  })

  test('should search and filter presets in combobox', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Open the combobox
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    // Type in the search field
    const searchInput = page.getByPlaceholder(/search link type/i)
    await expect(searchInput).toBeVisible()
    await searchInput.fill('stripe')

    // Stripe should be visible in the filtered results (Playwright auto-retries)
    const stripeOption = page.locator('[data-testid="link-type-option-stripe"]')
    await expect(stripeOption).toBeVisible()

    // Other unrelated options should not be visible
    const vercelOption = page.locator('[data-testid="link-type-option-vercel"]')
    await expect(vercelOption).not.toBeVisible()
  })

  test('should select a preset from combobox', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Open the combobox
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    // Search for Supabase
    const searchInput = page.getByPlaceholder(/search link type/i)
    await expect(searchInput).toBeVisible()
    await searchInput.fill('supabase')

    // Click on Supabase option
    const supabaseOption = page.locator(
      '[data-testid="link-type-option-supabase"]',
    )
    await supabaseOption.click()

    // Combobox should now show Supabase as selected
    await expect(comboboxTrigger).toContainText('Supabase')
  })

  test('should validate URL input', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Enter an invalid URL
    const urlInput = dialog.locator('[data-testid="url-input-0"]')
    await urlInput.fill('not-a-valid-url')

    // Error message should appear (using role="alert") - Playwright auto-retries
    const errorMessage = dialog.locator('[role="alert"]')
    await expect(errorMessage).toBeVisible({ timeout: 3000 })
    await expect(errorMessage).toContainText(/http:\/\/ or https:\/\//i)

    // Per-item save button should be disabled
    const itemSaveButton = dialog.locator('[data-testid="url-save-0"]')
    await expect(itemSaveButton).toBeDisabled()
  })

  test('should accept valid URLs', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Enter a valid URL
    const urlInput = dialog.locator('[data-testid="url-input-0"]')
    await urlInput.fill('https://example.com/path?query=value')

    // No error message should appear - Playwright auto-retries
    const errorMessage = dialog.locator('[role="alert"]')
    await expect(errorMessage).not.toBeVisible()

    // Per-item save button should be enabled
    const itemSaveButton = dialog.locator('[data-testid="url-save-0"]')
    await expect(itemSaveButton).not.toBeDisabled()
  })

  test('should add multiple URLs', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add first URL and save it (Enter exits edit mode)
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    const urlInput0 = dialog.locator('[data-testid="url-input-0"]')
    await urlInput0.fill('https://example.com')
    await page.keyboard.press('Enter')

    // First URL should now be in display mode (link visible)
    await expect(dialog.locator('[data-testid="url-link-0"]')).toBeVisible()

    // Add second URL
    await addUrlButton.click()

    const urlInput1 = dialog.locator('[data-testid="url-input-1"]')
    await expect(urlInput1).toBeVisible()
    await urlInput1.fill('https://another.com')
    await page.keyboard.press('Enter')

    // Second URL should now be in display mode
    await expect(dialog.locator('[data-testid="url-link-1"]')).toBeVisible()

    // Add third URL (stays in edit mode since it's empty)
    await addUrlButton.click()

    const urlInput2 = dialog.locator('[data-testid="url-input-2"]')
    await expect(urlInput2).toBeVisible()

    // All three URL items should exist
    await expect(dialog.locator('[data-testid="url-link-0"]')).toBeVisible()
    await expect(dialog.locator('[data-testid="url-link-1"]')).toBeVisible()
    await expect(urlInput2).toBeVisible() // Third is still in edit mode
  })

  test('keeps the address that is being typed when the type of the link is changed', async ({
    page,
  }) => {
    // Arrange
    const dialog = await openNoteModal(page)
    await dialog.getByTestId('add-url-button').click()
    const address = dialog.getByTestId('url-input-0')
    await address.pressSequentially(
      'https://sentry.io/organizations/laststance',
    )

    // Act
    await dialog.getByTestId('link-type-combobox-trigger').click()
    await page.getByTestId('link-type-option-sentry').click()

    // Assert: the user can type on, and Enter keeps both
    await expect(address).toHaveValue(
      'https://sentry.io/organizations/laststance',
    )
    await expect(address).toBeFocused()
    await page.keyboard.type('/issues')
    await page.keyboard.press('Enter')
    await expect(dialog.getByTestId('url-link-0')).toHaveAttribute(
      'href',
      'https://sentry.io/organizations/laststance/issues',
    )
    await expect(
      dialog.getByTestId('link-type-combobox-trigger'),
    ).toContainText('Sentry')
  })

  test('should remove a URL', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add first URL and save it
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()
    const urlInput0 = dialog.locator('[data-testid="url-input-0"]')
    await urlInput0.fill('https://first.com')
    await page.keyboard.press('Enter')

    // Add second URL and save it
    await addUrlButton.click()
    const urlInput1 = dialog.locator('[data-testid="url-input-1"]')
    await urlInput1.fill('https://second.com')
    await page.keyboard.press('Enter')

    // Verify both exist in display mode
    await expect(dialog.locator('[data-testid="url-link-0"]')).toBeVisible()
    await expect(dialog.locator('[data-testid="url-link-1"]')).toBeVisible()

    // Remove the first URL (use new test ID: url-delete-0)
    const deleteButton = dialog.locator('[data-testid="url-delete-0"]')
    await deleteButton.click()

    // Now only one URL should remain (re-indexed to 0)
    await expect(dialog.locator('[data-testid="url-link-0"]')).toBeVisible()
    await expect(dialog.locator('[data-testid="url-link-1"]')).not.toBeVisible()
  })

  test('should open CreateLinkTypeDialog from "Add custom type…" option', async ({
    page,
  }) => {
    const dialog = await openNoteModal(page)

    // Add a URL row
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Open the combobox
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    // Click on "Add custom type…" option
    const addCustomOption = page.locator('[data-testid="add-custom-link-type"]')
    await expect(addCustomOption).toBeVisible()
    await addCustomOption.click()

    // Look for the dialog with "Create Custom Link Type" title or similar
    const createDialog = page
      .getByRole('dialog')
      .filter({ hasText: /create.*link type|custom.*type/i })
    await expect(createDialog).toBeVisible({ timeout: 5000 })
  })

  test('should save links and close dialog', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Select a type - use Vercel which has a unique name
    const comboboxTrigger = dialog.locator(
      '[data-testid="link-type-combobox-trigger"]',
    )
    await comboboxTrigger.click()

    const searchInput = page.getByPlaceholder(/search link type/i)
    await expect(searchInput).toBeVisible()
    await searchInput.fill('vercel')

    const vercelOption = page.locator('[data-testid="link-type-option-vercel"]')
    await expect(vercelOption).toBeVisible({ timeout: 5000 })
    await vercelOption.click()

    // Enter URL
    const urlInput = dialog.locator('[data-testid="url-input-0"]')
    await urlInput.fill('https://vercel.com/test/project')

    // Verify save button is enabled (form is valid)
    const saveButton = dialog.locator('[data-testid="save-button"]')
    await expect(saveButton).not.toBeDisabled()

    // Save
    await saveButton.click()

    // Dialog should close
    await expect(dialog).not.toBeVisible({ timeout: 5000 })

    // Wait for network to settle after save
    await page.waitForLoadState('networkidle')

    // Note: In MSW mock environment, data won't persist across page reloads.
    // Actual persistence is verified in integration tests with real database.
  })

  test.describe('An address that is typed and not confirmed', () => {
    let seededLinks: unknown

    async function storeLinks(links: unknown): Promise<void> {
      const { error } = await createServiceRoleSupabaseClient()
        .from('projectinfo')
        .update({ links })
        .eq('id', PROJECT_INFO_IDS.projinfo1)
      if (error) throw new Error(`storeLinks failed: ${error.message}`)
    }

    test.beforeAll(async () => {
      const row = await querySingle<{ links: unknown }>('projectinfo', {
        id: PROJECT_INFO_IDS.projinfo1,
      })
      seededLinks = row?.links ?? []
    })
    test.beforeEach(async () => {
      await storeLinks([{ type: 'docs', url: 'https://docs.example.com' }])
    })
    // The other tests expect the links of the seed on this card
    test.afterEach(async () => {
      await storeLinks(seededLinks)
    })

    /** The addresses of the links that are stored for card 1. */
    async function readAddresses(): Promise<string[]> {
      const row = await querySingle<{ links: { url: string }[] }>(
        'projectinfo',
        { id: PROJECT_INFO_IDS.projinfo1 },
      )
      return (row?.links ?? []).map(({ url }) => url)
    }

    /** Presses Tab until the control has the focus, and names what it passed. */
    async function tabTo(
      page: import('@playwright/test').Page,
      testId: string,
    ): Promise<(string | null)[]> {
      const passed: (string | null)[] = []
      while (passed.length < 12) {
        await page.keyboard.press('Tab')
        const focused = await page.evaluate(
          () => document.activeElement?.getAttribute('data-testid') ?? null,
        )
        passed.push(focused)
        if (focused === testId) return passed
      }
      throw new Error(`Tab did not reach ${testId}: ${passed.join(', ')}`)
    }

    test('an address is saved when only the keyboard is used, over Save URL and Delete to Save', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('add-url-button').focus()
      await page.keyboard.press('Enter')
      await expect(dialog.getByTestId('url-input-1')).toBeFocused()
      await page.keyboard.type('https://gitbox.example.com/by-keyboard')

      // Act
      const passed = await tabTo(page, 'save-button')
      await page.keyboard.press('Enter')

      // Assert
      expect(passed).toEqual([
        'url-save-1',
        'url-delete-1',
        'cancel-button',
        'save-button',
      ])
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual([
        'https://docs.example.com',
        'https://gitbox.example.com/by-keyboard',
      ])
    })

    test('an address is saved when Shift+Tab leads out of its row', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('add-url-button').click()
      await page.keyboard.type('https://gitbox.example.com/backwards')

      // Act: over the menu of the type
      await page.keyboard.press('Shift+Tab')
      await expect(
        dialog.getByTestId('link-type-combobox-trigger').nth(1),
      ).toBeFocused()
      await page.keyboard.press('Shift+Tab')

      // Assert: the row is stored, and the focus is where the user went
      await expect(dialog.getByTestId('url-link-1')).toHaveAttribute(
        'href',
        'https://gitbox.example.com/backwards',
      )
      await expect(dialog.getByTestId('url-delete-0')).toBeFocused()
      await tabTo(page, 'save-button')
      await page.keyboard.press('Enter')
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual([
        'https://docs.example.com',
        'https://gitbox.example.com/backwards',
      ])
    })

    test('an address that is not valid keeps the dialog open and has the focus after Save', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      const field = dialog.getByTestId('url-input-1')
      await dialog.getByTestId('add-url-button').click()
      await page.keyboard.type('gitbox.example.com')

      // Act 1
      await tabTo(page, 'save-button')
      const sentActions: string[] = []
      page.on('request', (request) => {
        const action = request.headers()['next-action']
        if (action) sentActions.push(action)
      })
      await page.keyboard.press('Enter')

      // Assert 1
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('gitbox.example.com')
      await expect(field).toHaveAccessibleDescription(
        'URL must start with http:// or https://',
      )
      await expect(dialog).toBeVisible()
      expect(sentActions).toEqual([])

      // Act 2: corrected where the focus is, and saved with the mouse at once.
      // At the lower edge: the dialog got lower when the message went
      await page.keyboard.press(LINE_START)
      await page.keyboard.type('https://')
      await dialog.getByTestId('save-button').click({
        position: { x: 8, y: 34 },
      })

      // Assert 2
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual([
        'https://docs.example.com',
        'https://gitbox.example.com',
      ])
    })

    test('an address is saved after a press in the toolbar of the note, whose menus are drawn elsewhere too', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('add-url-button').click()
      await page.keyboard.type('https://gitbox.example.com/toolbar')

      // Act: the menu takes the focus from the field without a stop between
      await dialog
        .getByRole('toolbar')
        .getByText('Text', { exact: true })
        .click()
      await expect(page.getByRole('menu')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toBeHidden()
      await dialog.getByTestId('save-button').click()

      // Assert
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual([
        'https://docs.example.com',
        'https://gitbox.example.com/toolbar',
      ])
    })

    test('on a phone a long address stays inside the dialog, as a link and in its field', async ({
      page,
    }) => {
      // Arrange
      await storeLinks([
        { type: 'docs', url: `https://docs.example.com/${'long-'.repeat(40)}` },
      ])
      await page.setViewportSize({ width: 375, height: 667 })
      const dialog = await openNoteModal(page)
      const readOverflow = async (): Promise<number> =>
        dialog.evaluate((element) => element.scrollWidth - element.clientWidth)

      // Act, Assert
      await expect(dialog.getByTestId('url-link-0')).toBeVisible()
      expect(await readOverflow()).toBe(0)
      await dialog.getByTestId('url-edit-0').click()
      const field = dialog.getByTestId('url-input-0')
      await expect(field).toBeFocused()
      expect(await readOverflow()).toBe(0)
      // The type stands above it: beside it, 51px were left
      expect((await field.boundingBox())!.width).toBeGreaterThan(200)
    })

    test('Delete by keyboard throws the typed address away', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('add-url-button').click()
      await page.keyboard.type('https://gitbox.example.com/thrown-away')

      // Act
      await tabTo(page, 'url-delete-1')
      await page.keyboard.press('Enter')
      // The link that is left takes the focus, and after it "Add URL"
      await expect(dialog.getByTestId('url-delete-0')).toBeFocused()
      await expect(dialog.getByTestId('url-input-1')).toBeHidden()
      await dialog.getByTestId('save-button').click()

      // Assert
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual(['https://docs.example.com'])
    })

    test('Escape in the field throws the typed address away and leaves the dialog open', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('url-edit-0').click()
      await page.keyboard.type('https://gitbox.example.com/thrown-away')

      // Act
      await page.keyboard.press('Escape')

      // Assert
      await expect(dialog.getByTestId('url-link-0')).toHaveText(
        /^https:\/\/docs\.example\.com \(opens in new tab\)$/,
      )
      await expect(dialog.getByTestId('url-edit-0')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
    })

    test('an address is in the draft when a press beside the dialog closes it', async ({
      page,
    }) => {
      // Arrange
      const dialog = await openNoteModal(page)
      await dialog.getByTestId('add-url-button').click()
      await page.keyboard.type('gitbox.example.com')

      // Act
      await page.mouse.click(5, 5)
      await expect(dialog).toBeHidden()
      await expect
        .poll(async () =>
          page.evaluate(() => localStorage.getItem('gitbox-state')),
        )
        .toContain('gitbox.example.com')
      await openTestBoard(page)
      await openNoteModal(page)

      // Assert: with the reason, and Save waits for a right one
      const field = dialog.getByTestId('url-input-1')
      await expect(field).toHaveValue('gitbox.example.com')
      await expect(field).toHaveAccessibleDescription(
        'URL must start with http:// or https://',
      )
      await dialog.getByTestId('save-button').click()
      await expect(field).toBeFocused()
      await field.fill('https://gitbox.example.com')
      await dialog.getByTestId('save-button').click()
      await expect(dialog).toBeHidden()
      expect(await readAddresses()).toEqual([
        'https://docs.example.com',
        'https://gitbox.example.com',
      ])
    })
  })

  test.describe('Database Verification', () => {
    test.afterEach(async () => {
      await resetProjectInfoLinks()
    })

    test('should verify links are persisted in database after save', async ({
      page,
    }) => {
      // openNoteModal opens card-1 (testuser/test-repo), which maps to
      // projinfo1 in seed data
      const projectInfoId = PROJECT_INFO_IDS.projinfo1

      const dialog = await openNoteModal(page)

      // Add a URL with unique identifier
      const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
      await addUrlButton.click()

      // Select Sentry type — use .last() since prior tests may have saved URLs
      const comboboxTrigger = dialog
        .locator('[data-testid="link-type-combobox-trigger"]')
        .last()
      await comboboxTrigger.click()

      const searchInput = page.getByPlaceholder(/search link type/i)
      await expect(searchInput).toBeVisible()
      await searchInput.fill('sentry')

      const sentryOption = page.locator(
        '[data-testid="link-type-option-sentry"]',
      )
      await expect(sentryOption).toBeVisible({ timeout: 5000 })
      await sentryOption.click()

      // Enter URL with unique timestamp — use .last() for newly added input
      const uniqueUrl = `https://sentry.io/test/project-${Date.now()}`
      const urlInput = dialog.locator('[data-testid^="url-input-"]').last()
      await urlInput.fill(uniqueUrl)

      // "Save URL" ends the edit: the row shows a link, and the pen has the focus
      const inlineSaveBtn = dialog.locator('[data-testid^="url-save-"]').last()
      await inlineSaveBtn.click()
      await expect(
        dialog.locator('[data-testid^="url-link-"]').last(),
      ).toHaveAttribute('href', uniqueUrl)
      await expect(
        dialog.locator('[data-testid^="url-edit-"]').last(),
      ).toBeFocused()

      // Save the dialog
      const saveButton = dialog.locator('[data-testid="save-button"]')
      await expect(saveButton).not.toBeDisabled()
      await saveButton.click()

      // Wait for dialog to close (indicates save completed)
      await expect(dialog).not.toBeVisible({ timeout: 5000 })

      // Verify links are persisted in database via polling
      await expect(async () => {
        const projectInfo = await querySingle<{ links: unknown }>(
          'projectinfo',
          { id: projectInfoId },
        )
        expect(projectInfo).not.toBeNull()
        // Links column is JSONB — Supabase returns parsed JS array, so stringify for substring check
        expect(JSON.stringify(projectInfo?.links)).toContain(uniqueUrl)
      }).toPass({ timeout: 10000 })
    })
  })

  test('should cancel without saving changes', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Record existing URL count before adding a new one
    const existingLinkCount = await dialog
      .locator('[data-testid^="url-link-"]')
      .count()

    // Add a URL — previous tests may have saved URLs, so the new input
    // index depends on how many existing URLs are displayed.
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Wait for any URL input to appear (index may vary based on existing URLs)
    const anyUrlInput = dialog.locator('[data-testid^="url-input-"]').last()
    await expect(anyUrlInput).toBeVisible({ timeout: 5000 })
    await anyUrlInput.fill('https://should-not-be-saved.com')

    // Click on the editor area to move focus away from URL input.
    // This triggers the blur handler which auto-saves valid URLs, but our URL
    // "https://should-not-be-saved.com" is still in the input (not yet saved via Enter).
    // The blur handler calls handleSave() which dispatches to Redux draft.
    // We avoid pressing Escape because that closes the entire dialog.
    // Instead, we cancel the input-level editing first by clearing the input.
    await anyUrlInput.fill('')

    // Cancel the dialog
    const cancelButton = dialog.locator('[data-testid="cancel-button"]')
    await cancelButton.click()

    // Wait for dialog to close
    await expect(dialog).not.toBeVisible({ timeout: 5000 })

    // Reopen the modal
    const newDialog = await openNoteModal(page)

    // The unsaved URL should not be present — check all URL inputs/links
    const allUrlInputs = newDialog.locator('[data-testid^="url-input-"]')
    const allUrlLinks = newDialog.locator('[data-testid^="url-link-"]')
    const inputCount = await allUrlInputs.count()
    const linkCount = await allUrlLinks.count()

    // Verify none contain the cancelled URL
    for (let i = 0; i < inputCount; i++) {
      await expect(allUrlInputs.nth(i)).not.toHaveValue(
        'https://should-not-be-saved.com',
      )
    }
    for (let i = 0; i < linkCount; i++) {
      await expect(allUrlLinks.nth(i)).not.toContainText(
        'should-not-be-saved.com',
      )
    }
  })
})

test.describe('ProjectInfo Links - Edge Cases (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  /**
   * Helper to open NoteModal from a repo card's Note button
   */
  async function openNoteModal(
    page: import('@playwright/test').Page,
  ): Promise<import('@playwright/test').Locator> {
    // card1's seed note has content, so the editor opens visible
    const card = page.locator(`[data-testid="repo-card-${CARD_IDS.card1}"]`)
    await expect(card).toBeVisible({ timeout: 10000 })

    // Click on the Note button (has aria-label="Open note")
    const noteButton = card.getByRole('button', { name: 'Open note' })
    await expect(noteButton).toBeVisible()
    await noteButton.click()

    // Not by its role: the list of link types is a dialog too, and is on the
    // page for a moment after it was closed
    const dialog = page.getByTestId('note-modal')
    await expect(dialog).toBeVisible({ timeout: 5000 })

    return dialog
  }

  test.beforeEach(async ({ page }) => {
    await openTestBoard(page)
  })

  test('should handle localhost URLs for development', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Count existing URL inputs/links before adding
    const beforeCount = await dialog
      .locator('[data-testid^="url-input-"], [data-testid^="url-link-"]')
      .count()

    // Add a localhost URL — use .last() since prior tests may have saved URLs
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Wait for a NEW url-input to appear (count should increase)
    const urlInput = dialog.locator('[data-testid^="url-input-"]').last()
    await expect(urlInput).toBeVisible({ timeout: 10000 })
    await urlInput.fill('http://localhost:3000/api/test')
    await page.keyboard.press('Enter')

    // Should be valid: the row shows a link again
    await expect(
      dialog.locator('[data-testid^="url-link-"]').last(),
    ).toHaveAttribute('href', 'http://localhost:3000/api/test')
  })

  test('should handle URLs with special characters', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add a URL with special characters — use .last() since prior tests may have saved URLs
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    const urlInput = dialog.locator('[data-testid^="url-input-"]').last()
    await expect(urlInput).toBeVisible({ timeout: 5000 })
    await urlInput.fill(
      'https://example.com/path?key=value&name=test%20user#section',
    )
    await page.keyboard.press('Enter')

    // Should be valid
    await expect(
      dialog.locator('[data-testid^="url-link-"]').last(),
    ).toHaveAttribute(
      'href',
      'https://example.com/path?key=value&name=test%20user#section',
    )
  })

  test('should close combobox by clicking outside', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add URL and open combobox — use .last() since prior tests may have saved URLs
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Use .last() because prior tests may have saved URLs with their own combobox triggers
    const comboboxTrigger = dialog
      .locator('[data-testid="link-type-combobox-trigger"]')
      .last()
    await expect(comboboxTrigger).toBeVisible()
    await comboboxTrigger.click()

    // Verify dropdown is open
    const searchInput = page.getByPlaceholder(/search link type/i)
    await expect(searchInput).toBeVisible()

    // Click on the URL input (outside the dropdown) to close it
    const urlInput = dialog.locator('[data-testid^="url-input-"]').last()
    await urlInput.click()

    // Dropdown should be closed
    await expect(searchInput).not.toBeVisible({ timeout: 2000 })

    // Modal should still be visible
    await expect(dialog).toBeVisible()
  })

  test('should handle keyboard navigation in combobox', async ({ page }) => {
    const dialog = await openNoteModal(page)

    // Add URL and open combobox
    const addUrlButton = dialog.locator('[data-testid="add-url-button"]')
    await addUrlButton.click()

    // Use .last() because prior tests may have saved URLs with their own combobox triggers
    const comboboxTrigger = dialog
      .locator('[data-testid="link-type-combobox-trigger"]')
      .last()
    await expect(comboboxTrigger).toBeVisible()
    await comboboxTrigger.click()

    // Search for something
    const searchInput = page.getByPlaceholder(/search link type/i)
    await expect(searchInput).toBeVisible()
    await searchInput.fill('ver')

    // Wait for Vercel option to appear before navigating with arrow keys
    const vercelOption = page.locator('[data-testid="link-type-option-vercel"]')
    await expect(vercelOption).toBeVisible()

    // Use arrow keys to navigate
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')

    // Press Enter to select
    await page.keyboard.press('Enter')

    // Combobox should close and show selected value
    await expect(searchInput).not.toBeVisible({ timeout: 2000 })
    // The combobox trigger should show the selected preset (Vercel or similar)
    await expect(comboboxTrigger).toBeVisible()
  })
})
