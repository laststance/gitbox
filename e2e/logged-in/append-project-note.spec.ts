/**
 * Append Project Note E2E Tests (issue #345)
 *
 * An AI agent adds text to the note of a repository through the MCP server,
 * and the user reads it in the note dialog. The route, the database and the
 * editor run for real. What the tool makes of odd texts and of other writes is
 * in `src/tests/unit/lib/mcp/tools.test.ts`.
 *
 * Fixtures: laststance/nsx is card 4 on Test Board and has a note in the seed.
 */

import {
  extractAllText,
  parseSlateValue,
} from '../../src/lib/utils/slate-utils'
import { test, expect } from '../fixtures/coverage'
import { callMcpTool } from '../helpers/call-mcp-tool'
import { connectAgent, removeAgents } from '../helpers/connect-agent'
import {
  BOARD_IDS,
  CARD_IDS,
  PROJECT_INFO_IDS,
  REAL_AUTH,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
  querySingle,
  resetProjectInfoNotes,
} from '../helpers/db-query'

/** Moves the caret to the start of a line, on the Mac and on CI. */
const LINE_START = process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home'

test.describe('An agent adds to a note', REAL_AUTH, () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  let agent: Awaited<ReturnType<typeof connectAgent>>

  test.beforeAll(async () => {
    agent = await connectAgent(TEST_USER_ID, 'append-project-note.spec')
  })

  test.afterAll(async () => {
    await removeAgents([agent.clientId])
  })

  test.beforeEach(async () => {
    await resetProjectInfoNotes()
  })

  test.afterEach(async () => {
    await resetProjectInfoNotes()
  })

  /** Store a note for laststance/nsx, in the form the editor writes. */
  async function saveNoteOfNsx(note: string): Promise<void> {
    const { error } = await createServiceRoleSupabaseClient()
      .from('projectinfo')
      .update({ note })
      .eq('id', PROJECT_INFO_IDS.projinfo4)
    if (error) throw new Error(`saveNoteOfNsx failed: ${error.message}`)
  }

  test('the user reads the added lines after their own, which keep their formatting', async ({
    page,
  }) => {
    // Arrange
    await saveNoteOfNsx(
      JSON.stringify([
        { type: 'h2', children: [{ text: 'State' }] },
        {
          type: 'p',
          children: [{ text: 'The import ' }, { text: 'works', bold: true }],
        },
      ]),
    )

    // Act: the second call is the first one again, as after a lost answer
    const added = await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: 'v1 is live.\nNext: **the export**' },
      agent.accessToken,
    )
    const repeated = await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: 'v1 is live.\nNext: **the export**' },
      agent.accessToken,
    )

    // Assert: 5 + 16 characters were saved, 11 + 20 came to them
    expect(added).toEqual({
      ok: true,
      repo: 'laststance/nsx',
      cardId: CARD_IDS.card4,
      appended: true,
      charactersLeft: 19948,
    })
    expect(repeated).toMatchObject({ ok: true, appended: false })

    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    await page
      .getByTestId(`repo-card-${CARD_IDS.card4}`)
      .getByRole('button', { name: 'Open note' })
      .click()
    const editor = page.getByRole('dialog').getByTestId('note-editor')
    await expect(editor.getByRole('heading', { name: 'State' })).toBeVisible()
    await expect(editor.locator('strong', { hasText: 'works' })).toBeVisible()
    await expect(editor.locator('[data-slate-node="element"]')).toHaveText([
      'State',
      'The import works',
      'v1 is live.',
      'Next: **the export**',
    ])
  })

  test('text the user typed and did not save stays, with the added line after it, and Save keeps both', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const openNote = page
      .getByTestId(`repo-card-${CARD_IDS.card4}`)
      .getByRole('button', { name: 'Open note' })
    const dialog = page.getByTestId('note-modal')
    const editor = dialog.locator('[data-slate-editor="true"]')
    await openNote.click()
    await editor.click()
    await page.keyboard.type('Typed and not saved. ')
    await expect(editor).toContainText('Typed and not saved. ')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    // Act
    await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: 'v1 is live.' },
      agent.accessToken,
    )
    await openNote.click()

    // Assert
    const lines = editor.locator('[data-slate-node="element"]')
    await expect(lines).toHaveCount(2)
    await expect(lines.nth(0)).toContainText('Typed and not saved. ')
    await expect(lines.nth(0)).toContainText('CLI tool documentation')
    await expect(lines.nth(1)).toHaveText('v1 is live.')
    // Where the click put the caret depends on the width of the font
    const typedLine = (await lines.nth(0).textContent()) ?? ''
    // The dialog closes before the server has answered
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect
      .poll(async () => {
        const stored = await querySingle<{ note: string }>('projectinfo', {
          id: PROJECT_INFO_IDS.projinfo4,
        })
        return parseSlateValue(stored?.note).map((block) =>
          extractAllText([block]),
        )
      })
      .toEqual([typedLine, 'v1 is live.'])
  })

  test('text that is added while the dialog is open is there after Save, below the typed text', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const card = page.getByTestId(`repo-card-${CARD_IDS.card4}`)
    const dialog = page.getByTestId('note-modal')
    const editor = dialog.locator('[data-slate-editor="true"]')
    await card.getByRole('button', { name: 'Open note' }).click()
    await editor.click()
    await page.keyboard.press(LINE_START)
    await page.keyboard.type('Typed: ')
    await expect(editor).toHaveText('Typed: CLI tool documentation')

    // Act
    await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: 'v1 is live.' },
      agent.accessToken,
    )
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert
    await expect(
      page.getByText(
        'What was changed in the note or the links of laststance/nsx elsewhere meanwhile is kept.',
      ),
    ).toBeVisible()
    await expect(dialog).toBeHidden()
    await card.getByRole('button', { name: 'Open note' }).click()
    await expect(editor.locator('[data-slate-node="element"]')).toHaveText([
      'Typed: CLI tool documentation',
      'v1 is live.',
    ])
  })

  test('a note takes text up to 20,000 characters and not one more', async () => {
    // Arrange: the database counts the text of the document too
    await saveNoteOfNsx(
      JSON.stringify([{ type: 'p', children: [{ text: 'x'.repeat(19_990) }] }]),
    )

    // Act
    const fits = await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: '0123456789' },
      agent.accessToken,
    )
    const tooLong = await callMcpTool(
      'append_project_note',
      { repo: 'laststance/nsx', text: 'x' },
      agent.accessToken,
    )

    // Assert
    expect(fits).toMatchObject({ ok: true, appended: true, charactersLeft: 0 })
    expect(tooLong).toEqual({
      ok: false,
      code: 'NOTE_TOO_LONG',
      error: 'The note would be longer than 20000 characters',
      hints: { charactersLeft: 0 },
    })
  })
})
