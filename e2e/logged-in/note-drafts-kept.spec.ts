/**
 * Note Drafts Kept E2E Tests (issue #438)
 *
 * A text typed into the note dialog is a draft in this browser until it is
 * saved. A reload within 300 ms lost it, and a tab that was open before wrote
 * over the drafts another tab had stored since, of any repository.
 *
 * Fixtures: the notes of testuser/test-repo (card 1) and testuser/another-repo
 * (card 2) on Test Board. A second page of the same context is a second tab:
 * it has the localStorage of the first one and a sessionStorage of its own.
 */

import type { Locator, Page } from '@playwright/test'

import { test, expect } from '../fixtures/coverage'
import { openTestBoard } from '../helpers/board-at-rest'
import { CARD_IDS, resetProjectInfoNotes } from '../helpers/db-query'

const SELECT_ALL = process.platform === 'darwin' ? 'Meta+a' : 'Control+a'

const noteDialog = (page: Page): Locator => page.getByTestId('note-modal')
const editorOf = (page: Page): Locator =>
  noteDialog(page).locator('[data-slate-editor="true"]')

async function openNote(page: Page, cardId: string): Promise<void> {
  await page
    .getByTestId(`repo-card-${cardId}`)
    .getByRole('button', { name: 'Open note' })
    .click()
  await expect(editorOf(page)).toBeVisible()
}

/** Replaces the text of the open note and does not wait for anything after. */
async function typeNote(page: Page, text: string): Promise<void> {
  await editorOf(page).click()
  await page.keyboard.press(SELECT_ALL)
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text)
}

async function closeNote(page: Page): Promise<void> {
  await noteDialog(page).getByTestId('cancel-button').click()
  await expect(noteDialog(page)).toBeHidden()
}

/** Waits until a text is in the drafts that all tabs share. */
async function expectStoredDraft(page: Page, text: string): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(() => localStorage.getItem('gitbox-state') ?? ''),
    )
    .toContain(text)
}

/** A second tab on the same board. */
async function openSecondTab(page: Page): Promise<Page> {
  const secondTab = await page.context().newPage()
  await openTestBoard(secondTab)
  return secondTab
}

test.describe('Drafts of notes', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async () => {
    await resetProjectInfoNotes()
  })
  test.afterEach(async () => {
    await resetProjectInfoNotes()
  })

  test('the last keys before a reload are in the draft', async ({ page }) => {
    // Arrange
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await typeNote(page, 'Typed right before the reload')

    // Act
    await page.reload()

    // Assert
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await expect(editorOf(page)).toHaveText('Typed right before the reload')
  })

  test('letters that are typed and taken back at once leave no draft', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await editorOf(page).click()

    // Act: a fast hand is faster than React
    for (let round = 0; round < 10; round += 1) {
      await page.keyboard.press('x')
      await page.keyboard.press('Backspace')
    }
    await closeNote(page)
    await page.reload()

    // Assert
    const drafts = await page.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('gitbox-state') ?? '{}')
      // Nothing is stored at all before the first change
      return (stored.state?.draft.notes ?? {}) as object
    })
    expect(drafts).toEqual({})
  })

  test('a reload right after Save offers no draft', async ({ page }) => {
    // Arrange
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await typeNote(page, 'Typed first')
    await expectStoredDraft(page, 'Typed first')
    await typeNote(page, 'Saved text')

    // Act
    await noteDialog(page).getByTestId('save-button').click()
    await expect(noteDialog(page)).toBeHidden()
    await page.reload()

    // Assert
    const drafts = await page.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('gitbox-state') ?? '{}')
      return stored.state.draft.notes as object
    })
    expect(drafts).toEqual({})
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await expect(editorOf(page)).toHaveText('Saved text')
    await expect(noteDialog(page).getByText(/^Draft saved/)).toBeHidden()
  })

  test('a tab that was open before keeps the draft another tab stored for another repository', async ({
    page,
  }) => {
    // Arrange: the first tab has read the drafts when there were none, and its
    // dialog is open, so it reads them no more
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card2)
    const secondTab = await openSecondTab(page)
    await openNote(secondTab, CARD_IDS.card1)
    await typeNote(secondTab, 'Typed in the second tab')
    await expectStoredDraft(secondTab, 'Typed in the second tab')
    await secondTab.close()

    // Act
    await typeNote(page, 'Typed in the first tab')
    await expectStoredDraft(page, 'Typed in the first tab')

    // Assert
    await openTestBoard(page)
    await openNote(page, CARD_IDS.card1)
    await expect(editorOf(page)).toHaveText('Typed in the second tab')
    await closeNote(page)
    await openNote(page, CARD_IDS.card2)
    await expect(editorOf(page)).toHaveText('Typed in the first tab')
  })

  test('a tab that was open before opens the draft of a tab that is closed', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const secondTab = await openSecondTab(page)
    await openNote(secondTab, CARD_IDS.card1)
    await typeNote(secondTab, 'Typed in the second tab')
    // Closed at once: the text is written when the page goes
    await secondTab.close()
    await expectStoredDraft(page, 'Typed in the second tab')

    // Act: without a reload
    await openNote(page, CARD_IDS.card1)

    // Assert
    await expect(editorOf(page)).toHaveText('Typed in the second tab')
  })

  test('a reload of either tab shows the text typed in it for the same repository', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const secondTab = await openSecondTab(page)
    await openNote(page, CARD_IDS.card1)
    await openNote(secondTab, CARD_IDS.card1)
    await typeNote(page, 'Typed in the first tab')
    await expectStoredDraft(page, 'Typed in the first tab')
    await typeNote(secondTab, 'Typed in the second tab')
    await expectStoredDraft(page, 'Typed in the second tab')

    // Act
    await openTestBoard(page)
    await openTestBoard(secondTab)

    // Assert
    await openNote(page, CARD_IDS.card1)
    await expect(editorOf(page)).toHaveText('Typed in the first tab')
    await openNote(secondTab, CARD_IDS.card1)
    await expect(editorOf(secondTab)).toHaveText('Typed in the second tab')

    // The first tab only looked at its text, so the later one is still the
    // one a new tab gets
    await closeNote(page)
    await secondTab.close()
    const newTab = await openSecondTab(page)
    await openNote(newTab, CARD_IDS.card1)
    await expect(editorOf(newTab)).toHaveText('Typed in the second tab')
  })
})
