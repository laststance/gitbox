/**
 * Comment Inline Edit E2E Tests
 *
 * Tests for Phase 4: Inline Edit for RepoCard comments
 * Verifies click-to-edit, character counter, keyboard shortcuts, and auto-save.
 *
 * @see https://github.com/laststance/gitbox/issues/20
 *
 * @remarks
 * These tests verify:
 * - Click on comment triggers edit mode (CommentInlineEdit)
 * - Character counter displays correctly (0/300)
 * - Escape key cancels editing and returns to display mode
 * - Enter key saves the comment
 * - Auto-save with debounce persists changes
 * - Cancel/Save buttons work correctly
 * - A click outside the editor closes it, and still does what it was made for
 */

import { test, expect } from '../fixtures/coverage'
import {
  querySingle,
  PROJECT_INFO_IDS,
  BOARD_IDS,
  CARD_IDS,
  resetProjectInfoComments,
} from '../helpers/db-query'

test.describe('Comment Inline Edit on RepoCard (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  const BOARD_URL = `/board/${BOARD_IDS.testBoard}`

  // Reset comments before each test to ensure clean state (real DB persists mutations)
  test.beforeEach(async ({ page }) => {
    await resetProjectInfoComments()
    await page.goto(BOARD_URL)
    await page.waitForLoadState('networkidle')
    // Wait for kanban board to load
    await expect(
      page.locator('[data-testid^="repo-card-"]').first(),
    ).toBeVisible({
      timeout: 10000,
    })
  })

  test('should open edit mode when clicking on existing comment', async ({
    page,
  }) => {
    // card-1 has comment - capture the displayed text before editing
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await expect(card1CommentDisplay).toBeVisible({ timeout: 10000 })
    const commentText = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-text"]`,
    )
    const displayedText = await commentText.textContent()

    // Click on comment to edit
    await card1CommentDisplay.click()

    // Should show inline edit textarea
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Should have textarea pre-filled with the displayed comment
    const textarea = inlineEdit.locator('textarea')
    await expect(textarea).toBeVisible()
    // The textarea value should match what was displayed on the card
    const textareaValue = await textarea.inputValue()
    expect(textareaValue).toBeTruthy()
    expect(textareaValue).toBe(displayedText)
  })

  test('should display character counter in edit mode', async ({ page }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit to appear
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Character counter should be visible
    const counter = inlineEdit.locator('[data-testid="character-counter"]')
    await expect(counter).toBeVisible()

    // Should display format like "XX/2000" (COMMENT_MAX_LENGTH)
    await expect(counter).toContainText('/2000')
  })

  test('should cancel edit and return to display mode on Escape key', async ({
    page,
  }) => {
    // card-1 has comment - capture the current text before editing
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await expect(card1CommentDisplay).toBeVisible({ timeout: 10000 })
    const originalText = await card1CommentDisplay.textContent()

    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Type some changes
    const textarea = inlineEdit.locator('textarea')
    await textarea.fill('Modified comment that should be cancelled')

    // Press Escape to cancel
    await textarea.press('Escape')

    // Should return to display mode with the original text preserved
    await expect(inlineEdit).not.toBeVisible({ timeout: 5000 })
    await expect(card1CommentDisplay).toBeVisible()
    await expect(card1CommentDisplay).toHaveText(originalText!)
    await expect(card1CommentDisplay).not.toContainText('Modified comment')
  })

  test('should save comment on Enter key (without Shift)', async ({ page }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    const textarea = inlineEdit.locator('textarea')
    const newComment = 'New comment saved with Enter key'
    await textarea.fill(newComment)

    // Press Enter to save. Closing the editor takes the focus from the
    // field, and leaving the field saves too: one request has to be enough
    let savesSent = 0
    page.on('request', (request) => {
      if (request.headers()['next-action'] !== undefined) savesSent += 1
    })
    await textarea.press('Enter')

    // Should return to display mode
    await expect(inlineEdit).not.toBeVisible({ timeout: 5000 })
    await expect(card1CommentDisplay).toBeVisible()

    // New comment should be displayed
    await expect(card1CommentDisplay).toContainText(newComment)
    await expect(page.getByText('Comment saved', { exact: true })).toBeVisible()
    expect(savesSent).toBe(1)
  })

  // Issue #410: one Escape turned the save on leaving off for good
  test('an editor that was closed with Escape saves again when it is left the next time', async ({
    page,
  }) => {
    // Arrange
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const comment = card.getByTestId('comment-display')
    const textarea = card.getByTestId('comment-textarea')
    await comment.click()
    await textarea.fill('Given up with Escape')
    await textarea.press('Escape')
    await expect(comment).toContainText('npmリリース完了')

    // Act: the text that was given up is gone, and the next one is saved
    await comment.click()
    await expect(textarea).toHaveValue(/^npmリリース完了/)
    await textarea.fill('Saved when the field was left')
    await textarea.blur()

    // Assert
    await expect
      .poll(async () => {
        const row = await querySingle<{ comment: string }>('projectinfo', {
          id: PROJECT_INFO_IDS.projinfo1,
        })
        return row?.comment
      })
      .toBe('Saved when the field was left')
  })

  test('should open edit mode when clicking on empty state', async ({
    page,
  }) => {
    // card-3 has empty comment - should show empty state
    const card3EmptyState = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card3}"] [data-testid="comment-empty-state"]`,
    )
    await expect(card3EmptyState).toBeVisible({ timeout: 10000 })

    // Click on empty state to add comment
    await card3EmptyState.click()

    // Should show inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card3}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Textarea should be empty
    const textarea = inlineEdit.locator('textarea')
    await expect(textarea).toHaveValue('')
  })

  test('should show Save button in edit mode (no cancel button)', async ({
    page,
  }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Should have Save button (checkmark only)
    const saveButton = inlineEdit.locator('[data-testid="comment-save-btn"]')
    await expect(saveButton).toBeVisible()

    // Should NOT have Cancel button (removed for cleaner UX)
    const cancelButton = inlineEdit.locator(
      '[data-testid="comment-cancel-btn"]',
    )
    await expect(cancelButton).not.toBeVisible()
  })

  test('should cancel edit when pressing Escape key', async ({ page }) => {
    // card-1 has comment - capture the current text before editing
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await expect(card1CommentDisplay).toBeVisible({ timeout: 10000 })
    const originalText = await card1CommentDisplay.textContent()

    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Type some changes
    const textarea = inlineEdit.locator('textarea')
    await textarea.fill('This should be cancelled')

    // Press Escape to cancel (no cancel button in new design)
    await textarea.press('Escape')

    // Should return to display mode with the same text as before editing
    await expect(inlineEdit).not.toBeVisible({ timeout: 5000 })
    await expect(card1CommentDisplay).toBeVisible()
    // Verify the original text is preserved (Escape cancels the edit)
    await expect(card1CommentDisplay).toHaveText(originalText!)
  })

  test('should save comment when clicking Save button', async ({ page }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    const textarea = inlineEdit.locator('textarea')
    const newComment = 'Comment saved via Save button'
    await textarea.fill(newComment)

    // Click Save button
    const saveButton = inlineEdit.locator('[data-testid="comment-save-btn"]')
    await saveButton.click()

    // Should return to display mode with new comment
    await expect(inlineEdit).not.toBeVisible({ timeout: 5000 })
    await expect(card1CommentDisplay).toBeVisible()
    await expect(card1CommentDisplay).toContainText(newComment)
  })

  test('should verify comment is persisted in database after save', async ({
    page,
  }) => {
    // card-1 uses projinfo1 for its project info
    const projectInfoId = PROJECT_INFO_IDS.projinfo1

    // Navigate to board
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await expect(card1CommentDisplay).toBeVisible({ timeout: 10000 })
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    const textarea = inlineEdit.locator('textarea')
    const uniqueComment = `DB verified comment ${Date.now()}`
    await textarea.fill(uniqueComment)

    // Save the comment
    const saveButton = inlineEdit.locator('[data-testid="comment-save-btn"]')
    await saveButton.click()

    // Wait for edit mode to close (confirms save was triggered)
    await expect(inlineEdit).not.toBeVisible({ timeout: 5000 })

    // Poll database until comment is persisted (server action may be async)
    await expect(async () => {
      const projectInfo = await querySingle<{ comment: string }>(
        'projectinfo',
        {
          id: projectInfoId,
        },
      )
      expect(projectInfo).not.toBeNull()
      expect(projectInfo?.comment).toBe(uniqueComment)
    }).toPass({ timeout: 10000 })
  })

  test('should show character count warning when approaching limit', async ({
    page,
  }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Type a long comment (> 90% of 2000 = 1800 for warning state)
    const textarea = inlineEdit.locator('textarea')
    const longText = 'A'.repeat(1900) // 1900 characters (above 90% threshold)
    await textarea.fill(longText)

    // Character counter should show warning state (theme warning token)
    const counter = inlineEdit.locator('[data-testid="character-counter"]')
    await expect(counter).toContainText('1900/2000')

    await expect(counter).toHaveClass(/text-warning/)
  })

  test('should disable Save button when over character limit', async ({
    page,
  }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Type a comment over limit (> 2000 chars = COMMENT_MAX_LENGTH)
    const textarea = inlineEdit.locator('textarea')
    const overLimitText = 'A'.repeat(2010) // 2010 characters
    await textarea.fill(overLimitText)

    // Save button should be disabled
    const saveButton = inlineEdit.locator('[data-testid="comment-save-btn"]')
    await expect(saveButton).toBeDisabled()

    // Character counter should show error state (a red fill under its label)
    const counter = inlineEdit.locator('[data-testid="character-counter"]')
    await expect(counter).toContainText('2010/2000')
    await expect(counter).toHaveClass(/(^|\s)bg-destructive(\s|$)/)
  })

  test('should auto-focus textarea when opening edit mode', async ({
    page,
  }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    // Textarea should be focused
    const textarea = inlineEdit.locator('textarea')
    await expect(textarea).toBeFocused()
  })

  test('should allow multiline input with Shift+Enter', async ({ page }) => {
    // card-1 has comment
    const card1CommentDisplay = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-display"]`,
    )
    await card1CommentDisplay.click()

    // Wait for inline edit
    const inlineEdit = page.locator(
      `[data-testid="repo-card-${CARD_IDS.card1}"] [data-testid="comment-inline-edit"]`,
    )
    await expect(inlineEdit).toBeVisible({ timeout: 5000 })

    const textarea = inlineEdit.locator('textarea')

    // Type multiline content directly (Shift+Enter inserts newline in textarea)
    // Use fill with newline character to verify multiline support
    const multilineText = 'Line 1\nLine 2'
    await textarea.fill(multilineText)

    // Should still be in edit mode (not saved by Enter key)
    await expect(inlineEdit).toBeVisible()

    // Textarea should have both lines
    await expect(textarea).toHaveValue(multilineText)
  })

  test('a click on the board closes the editor and saves what was typed, once', async ({
    page,
  }) => {
    // Arrange
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const comment = card.getByTestId('comment-display')
    const editor = card.getByTestId('comment-inline-edit')
    await comment.click()
    await card.getByTestId('comment-textarea').fill('Saved by a click outside')
    let savesSent = 0
    page.on('request', (request) => {
      if (request.headers()['next-action'] !== undefined) savesSent += 1
    })

    // Act
    await page.getByRole('heading', { name: 'Planning' }).click()

    // Assert
    await expect(editor).toBeHidden()
    await expect(comment).toHaveText('Saved by a click outside')
    await expect
      .poll(async () => {
        const row = await querySingle<{ comment: string }>('projectinfo', {
          id: PROJECT_INFO_IDS.projinfo1,
        })
        return row?.comment
      })
      .toBe('Saved by a click outside')
    expect(savesSent).toBe(1)
  })

  // Value: protects=a button under the open editor answers the first click; fails_when=the editor closes on the press, the card gets lower and the button is gone from under the mouse when it is let go; why_new=the editor closed with a key or its own button only; seam=the board page in a browser with a real mouse; no_claim=none
  test('the click on Note that closes the editor opens the note too', async ({
    page,
  }) => {
    // Arrange: Note stands below the editor
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    await card.getByTestId('comment-display').click()
    await expect(card.getByTestId('comment-inline-edit')).toBeVisible()

    // Act
    await card.getByRole('button', { name: 'Open note' }).click()

    // Assert
    await expect(page.getByTestId('note-modal')).toBeVisible()
    await expect(card.getByTestId('comment-inline-edit')).toBeHidden()
  })

  // Value: protects=the card's own menu opens with one click while its comment is edited; fails_when=the menu stops the click before the editor hears of it, or the closing editor takes the focus and the menu closes; why_new=the menu opens on the press and stops its click at a wrapper, and in a unit test React listens elsewhere on the page than in the app; seam=the board page in a browser; no_claim=what the items do
  test('the click that opens the menu of the card closes the editor', async ({
    page,
  }) => {
    // Arrange
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    await card.getByTestId('comment-display').click()
    await expect(card.getByTestId('comment-inline-edit')).toBeVisible()

    // Act
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()

    // Assert
    await expect(card.getByTestId('comment-inline-edit')).toBeHidden()
    await expect(
      page.getByRole('menuitem', { name: 'Hide Comment' }),
    ).toBeVisible()
  })
})
