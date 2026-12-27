/**
 * Note Changed Elsewhere E2E Tests (issue #425)
 *
 * The note dialog is open in one tab while the note of the same repository is
 * saved in another one. Save used to write over it without a word. The second
 * tab is a second page of the same browser, so both go through the app.
 *
 * Fixtures: testuser/test-repo is card 1 on Test Board. Its note in the seed is
 * "Important project notes here".
 */

import type { Locator, Page } from '@playwright/test'

import { test, expect } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  PROJECT_INFO_IDS,
  createServiceRoleSupabaseClient,
  querySingle,
  resetProjectInfoNotes,
} from '../helpers/db-query'

const SELECT_ALL = process.platform === 'darwin' ? 'Meta+a' : 'Control+a'

const DOCS = { type: 'docs', url: 'https://docs.example.com' }
const SENTRY = { type: 'sentry', url: 'https://sentry.example.com' }

const noteDialog = (page: Page): Locator => page.getByTestId('note-modal')
const editorOf = (page: Page): Locator =>
  noteDialog(page).locator('[data-slate-editor="true"]')
const saveButton = (page: Page): Locator =>
  noteDialog(page).getByTestId('save-button')

/** Presses "Open note" on card 1 of the board that is open. */
async function pressOpenNote(page: Page): Promise<void> {
  await page
    .getByTestId(`repo-card-${CARD_IDS.card1}`)
    .getByRole('button', { name: 'Open note' })
    .click()
  await expect(editorOf(page)).toBeVisible()
}

/** Opens the board and the note of card 1. */
async function openNote(page: Page): Promise<void> {
  await page.goto(`/board/${BOARD_IDS.testBoard}`)
  await page.waitForLoadState('networkidle')
  await pressOpenNote(page)
}

/** Replaces the text of the open note. */
async function typeNote(page: Page, text: string): Promise<void> {
  await editorOf(page).click()
  await page.keyboard.press(SELECT_ALL)
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text)
  await expect(editorOf(page)).toHaveText(text)
}

/** Saves another text for the same repository in a tab of its own. */
async function saveInAnotherTab(page: Page, text: string): Promise<void> {
  const otherTab = await page.context().newPage()
  await openNote(otherTab)
  await typeNote(otherTab, text)
  await saveButton(otherTab).click()
  await expect(noteDialog(otherTab)).toBeHidden()
  await otherTab.close()
}

/** The stored note as text, and its links. */
async function readStored(): Promise<{ note: string; links: unknown }> {
  const row = await querySingle<{ note: string; links: unknown }>(
    'projectinfo',
    { id: PROJECT_INFO_IDS.projinfo1 },
  )
  const { note, links } = row ?? { note: '', links: [] }
  const text = note.startsWith('[')
    ? (JSON.parse(note) as { children: { text: string }[] }[])
        .map(({ children }) => children.map((leaf) => leaf.text).join(''))
        .join('\n')
    : note
  return { note: text, links }
}

async function saveLinks(links: object[]): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .update({ links })
    .eq('id', PROJECT_INFO_IDS.projinfo1)
  if (error) throw new Error(`saveLinks failed: ${error.message}`)
}

test.describe('A note that is changed elsewhere while its dialog is open', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  let seededLinks: object[]

  test.beforeAll(async () => {
    seededLinks = (await readStored()).links as object[]
  })
  test.beforeEach(async () => {
    await resetProjectInfoNotes()
  })
  test.afterEach(async () => {
    await resetProjectInfoNotes()
    await saveLinks(seededLinks)
  })

  test('Save writes nothing and lets the user look at both texts before one replaces the other', async ({
    page,
  }) => {
    // Arrange
    await openNote(page)
    await typeNote(page, 'Typed here')
    await saveInAnotherTab(page, 'Written in another tab')

    // Act 1
    await saveButton(page).click()

    // Assert 1: the dialog is open with the typed text, and says what happened
    const dialog = noteDialog(page)
    await expect(dialog.getByRole('status')).toHaveText(
      'This note was changed elsewhere after you started to write. Save replaces the saved note with your text.',
    )
    await expect(editorOf(page)).toHaveText('Typed here')
    expect((await readStored()).note).toBe('Written in another tab')

    // Act 2: by keyboard, from where the focus is
    const swap = dialog.getByTestId('swap-note-versions')
    await expect(swap).toHaveText('Show the saved note')
    await expect(swap).toBeFocused()
    await page.keyboard.press('Enter')

    // Assert 2
    await expect(editorOf(page)).toHaveText('Written in another tab')
    await expect(dialog.getByRole('status')).toHaveText(
      'This is the saved note. Save keeps it and drops your text.',
    )
    await expect(swap).toBeFocused()
    // It is there to read and to copy from
    await expect(editorOf(page)).toHaveAttribute('contenteditable', 'false')
    await expect(dialog.getByRole('toolbar')).toHaveCount(0)

    // Act 3
    await expect(swap).toHaveText('Show my text')
    await swap.click()
    await expect(editorOf(page)).toHaveText('Typed here')
    await saveButton(page).click()

    // Assert 3
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Project info saved')).toBeVisible()
    expect((await readStored()).note).toBe('Typed here')
  })

  test('Save keeps the saved note when that is the one on the screen', async ({
    page,
  }) => {
    // Arrange
    await openNote(page)
    await typeNote(page, 'Typed here')
    await saveInAnotherTab(page, 'Written in another tab')
    await saveButton(page).click()
    await noteDialog(page).getByTestId('swap-note-versions').click()
    await expect(editorOf(page)).toHaveText('Written in another tab')

    // Act
    await saveButton(page).click()

    // Assert: no draft of the other text is left
    await expect(noteDialog(page)).toBeHidden()
    expect((await readStored()).note).toBe('Written in another tab')
    await pressOpenNote(page)
    await expect(editorOf(page)).toHaveText('Written in another tab')
    await expect(
      noteDialog(page).getByTestId('swap-note-versions'),
    ).toBeHidden()
  })

  test('the choice is still there when the dialog is closed and the note is opened again', async ({
    page,
  }) => {
    // Arrange
    await openNote(page)
    await typeNote(page, 'Typed here')
    await saveInAnotherTab(page, 'Written in another tab')
    await saveButton(page).click()
    await expect(
      noteDialog(page).getByTestId('swap-note-versions'),
    ).toBeVisible()

    // Act
    await page.keyboard.press('Escape')
    await expect(noteDialog(page)).toBeHidden()
    await pressOpenNote(page)

    // Assert
    await expect(editorOf(page)).toHaveText('Typed here')
    await noteDialog(page).getByTestId('swap-note-versions').click()
    await expect(editorOf(page)).toHaveText('Written in another tab')
    expect((await readStored()).note).toBe('Written in another tab')
  })

  test('a link of each side is saved, also while there are two texts', async ({
    page,
  }) => {
    // Arrange
    await saveLinks([DOCS])
    await openNote(page)
    await typeNote(page, 'Typed here')
    await noteDialog(page).getByTestId('add-url-button').click()
    await noteDialog(page)
      .getByTestId('url-input-1')
      .fill('https://gitbox.vercel.app')
    await page.keyboard.press('Enter')
    await saveInAnotherTab(page, 'Written in another tab')
    await saveLinks([DOCS, SENTRY])

    // Act
    await saveButton(page).click()
    await expect(
      noteDialog(page).getByTestId('swap-note-versions'),
    ).toBeVisible()
    await saveButton(page).click()

    // Assert
    await expect(noteDialog(page)).toBeHidden()
    const stored = await readStored()
    expect(stored.note).toBe('Typed here')
    expect((stored.links as { url: string }[]).map(({ url }) => url)).toEqual([
      'https://docs.example.com',
      'https://sentry.example.com',
      'https://gitbox.vercel.app',
    ])
  })

  test('Project Cockpit asks in the same way, and shows the saved text until the user has chosen', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit?repo=testuser/test-repo')
    const details = page.getByRole('dialog', {
      name: 'testuser/test-repo',
      exact: true,
      // The note dialog lies over it
      includeHidden: true,
    })
    await details.getByRole('button', { name: 'Edit Note & Links' }).click()
    await typeNote(page, 'Typed on Project Cockpit')
    await saveInAnotherTab(page, 'Written on the board')

    // Act 1
    await saveButton(page).click()

    // Assert 1
    await expect(
      noteDialog(page).getByTestId('swap-note-versions'),
    ).toBeFocused()
    await expect(editorOf(page)).toHaveText('Typed on Project Cockpit')
    expect((await readStored()).note).toBe('Written on the board')
    await expect(details.getByText('Written on the board')).toBeVisible()

    // Act 2
    await saveButton(page).click()

    // Assert 2
    await expect(noteDialog(page)).toBeHidden()
    await expect(details.getByText('Typed on Project Cockpit')).toBeVisible()
    await expect
      .poll(async () => (await readStored()).note)
      .toBe('Typed on Project Cockpit')
  })

  test('on a phone the notice, its button and Save are inside the dialog', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 375, height: 667 })
    await openNote(page)
    await typeNote(page, 'Typed here')
    await saveInAnotherTab(page, 'Written in another tab')

    // Act
    await saveButton(page).click()
    const swap = noteDialog(page).getByTestId('swap-note-versions')
    await expect(swap).toBeInViewport()

    // Assert
    const dialogBox = (await noteDialog(page).boundingBox())!
    for (const control of [swap, saveButton(page)]) {
      await control.scrollIntoViewIfNeeded()
      const box = (await control.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(dialogBox.x)
      expect(box.x + box.width).toBeLessThanOrEqual(
        dialogBox.x + dialogBox.width,
      )
    }
    expect(
      await noteDialog(page).evaluate(
        (dialog) => dialog.scrollWidth <= dialog.clientWidth,
      ),
    ).toBe(true)
  })
})
