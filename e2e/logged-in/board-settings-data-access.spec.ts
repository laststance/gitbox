/**
 * Board Settings Data Access E2E Tests
 *
 * What the database itself does when a part of a board's settings is saved,
 * asked directly through the REST API the way any signed-in browser can.
 *
 * `merge_board_settings(p_board_id, p_patch)` writes the keys it is given and
 * leaves the others, so two tabs that show the same board do not undo each
 * other's choice (issue #371). The unit tests of the server actions replace
 * this function with a stub; only a real database can show that it merges,
 * and whose boards it changes.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import {
  OTHER_USER,
  TEST_USER_ID,
  createAnonSupabaseClient,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
} from '../helpers/db-query'

/** A board only this spec writes. */
const SPEC_BOARD_ID = '00000000-0000-0000-0000-000000371001'

/** The board does not exist, or is not the caller's. */
const NO_BOARD_CHANGED = 'P0002'
/** The caller may not execute the function. */
const NOT_ALLOWED = '42501'
/** The patch does not have the shape of settings. */
const CHECK_VIOLATION = '23514'

/** Settings with a value on each of the three levels. */
const FULL_SETTINGS = {
  showSubtitle: true,
  cardDisplay: {
    showGitHubDescription: true,
    showComment: true,
    commentText: { fontSize: 'sm', fontWeight: 'normal' },
  },
}

/** Take away the board of this spec, also after an interrupted run. */
async function removeSpecBoard(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('board')
    .delete()
    .eq('id', SPEC_BOARD_ID)
  if (error) throw new Error(`removeSpecBoard failed: ${error.message}`)
}

/**
 * Create the board of this spec for the test user.
 * @param settings - What `board.settings` holds before the call under test.
 */
async function insertSpecBoard(settings: unknown): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('board')
    .insert({
      id: SPEC_BOARD_ID,
      user_id: TEST_USER_ID,
      name: 'Data access: board settings',
      settings,
    })
  if (error) throw new Error(`insertSpecBoard failed: ${error.message}`)
}

/**
 * The stored settings of a board, whoever owns it.
 * @param boardId - The board to read.
 */
async function readStoredSettings(boardId: string): Promise<unknown> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('board')
    .select('settings')
    .eq('id', boardId)
    .single()
  if (error) throw new Error(`readStoredSettings failed: ${error.message}`)
  return data.settings
}

test.describe('Board settings data access', () => {
  test.beforeEach(removeSpecBoard)
  test.afterEach(removeSpecBoard)

  test('a font weight that is saved leaves every other setting as it was', async () => {
    // Arrange
    await insertSpecBoard(FULL_SETTINGS)

    // Act
    const merged = await createTestUserSupabaseClient().rpc(
      'merge_board_settings',
      {
        p_board_id: SPEC_BOARD_ID,
        p_patch: { cardDisplay: { commentText: { fontWeight: 'semibold' } } },
      },
    )

    // Assert: the answer is what is stored
    const expected = {
      showSubtitle: true,
      cardDisplay: {
        showGitHubDescription: true,
        showComment: true,
        commentText: { fontSize: 'sm', fontWeight: 'semibold' },
      },
    }
    expect(merged.error).toBeNull()
    expect(merged.data).toEqual(expected)
    expect(await readStoredSettings(SPEC_BOARD_ID)).toEqual(expected)
  })

  test('a hidden subtitle leaves the settings of the cards as they were', async () => {
    // Arrange
    await insertSpecBoard(FULL_SETTINGS)

    // Act
    const merged = await createTestUserSupabaseClient().rpc(
      'merge_board_settings',
      { p_board_id: SPEC_BOARD_ID, p_patch: { showSubtitle: false } },
    )

    // Assert
    expect(merged.error).toBeNull()
    expect(await readStoredSettings(SPEC_BOARD_ID)).toEqual({
      showSubtitle: false,
      cardDisplay: {
        showGitHubDescription: true,
        showComment: true,
        commentText: { fontSize: 'sm', fontWeight: 'normal' },
      },
    })
  })

  test('settings saved at the same moment are all stored', async () => {
    // Arrange
    await insertSpecBoard(FULL_SETTINGS)
    const user = createTestUserSupabaseClient()

    // Act: five saves are on their way together, each of another setting
    const answers = await Promise.all(
      [
        { showSubtitle: false },
        { cardDisplay: { showGitHubDescription: false } },
        { cardDisplay: { showComment: false } },
        { cardDisplay: { commentText: { fontSize: 'lg' } } },
        { cardDisplay: { commentText: { fontWeight: 'medium' } } },
      ].map((patch) =>
        user.rpc('merge_board_settings', {
          p_board_id: SPEC_BOARD_ID,
          p_patch: patch,
        }),
      ),
    )

    // Assert
    expect(answers.map((answer) => answer.error)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ])
    expect(await readStoredSettings(SPEC_BOARD_ID)).toEqual({
      showSubtitle: false,
      cardDisplay: {
        showGitHubDescription: false,
        showComment: false,
        commentText: { fontSize: 'lg', fontWeight: 'medium' },
      },
    })
  })

  for (const { title, settings } of [
    { title: 'no settings at all', settings: null },
    { title: 'empty settings', settings: {} },
    { title: 'settings that are a list', settings: ['old'] },
    { title: 'card settings that are a text', settings: { cardDisplay: 'x' } },
  ]) {
    test(`a board with ${title} takes the first choice`, async () => {
      // Arrange
      await insertSpecBoard(settings)

      // Act
      const merged = await createTestUserSupabaseClient().rpc(
        'merge_board_settings',
        {
          p_board_id: SPEC_BOARD_ID,
          p_patch: { cardDisplay: { commentText: { fontSize: 'lg' } } },
        },
      )

      // Assert
      expect(merged.error).toBeNull()
      expect(await readStoredSettings(SPEC_BOARD_ID)).toEqual({
        cardDisplay: { commentText: { fontSize: 'lg' } },
      })
    })
  }

  for (const { title, patch } of [
    { title: 'a list', patch: [{ showSubtitle: false }] },
    { title: 'a text', patch: 'showSubtitle' },
    { title: 'null', patch: null },
    { title: 'card settings that are a text', patch: { cardDisplay: 'off' } },
    { title: 'card settings that are null', patch: { cardDisplay: null } },
    {
      title: 'a comment text that is a number',
      patch: { cardDisplay: { commentText: 12 } },
    },
  ]) {
    test(`${title} in place of settings is refused and changes nothing`, async () => {
      // Arrange
      await insertSpecBoard(FULL_SETTINGS)

      // Act
      const merged = await createTestUserSupabaseClient().rpc(
        'merge_board_settings',
        { p_board_id: SPEC_BOARD_ID, p_patch: patch },
      )

      // Assert
      expect(merged.error?.code).toBe(CHECK_VIOLATION)
      expect(await readStoredSettings(SPEC_BOARD_ID)).toEqual({
        showSubtitle: true,
        cardDisplay: {
          showGitHubDescription: true,
          showComment: true,
          commentText: { fontSize: 'sm', fontWeight: 'normal' },
        },
      })
    })
  }

  test("another user's board is not changed, and the caller is told", async () => {
    // Arrange
    const before = await readStoredSettings(OTHER_USER.boardId)

    // Act
    const merged = await createTestUserSupabaseClient().rpc(
      'merge_board_settings',
      { p_board_id: OTHER_USER.boardId, p_patch: { showSubtitle: false } },
    )

    // Assert
    expect(merged.data).toBeNull()
    expect(merged.error?.code).toBe(NO_BOARD_CHANGED)
    expect(await readStoredSettings(OTHER_USER.boardId)).toEqual(before)
  })

  for (const { role, createClient } of [
    { role: 'a visitor', createClient: createAnonSupabaseClient },
    { role: 'the service role', createClient: createServiceRoleSupabaseClient },
  ]) {
    test(`${role} may not call the function`, async () => {
      // Arrange
      await insertSpecBoard(FULL_SETTINGS)

      // Act
      const merged = await createClient().rpc('merge_board_settings', {
        p_board_id: SPEC_BOARD_ID,
        p_patch: { showSubtitle: false },
      })

      // Assert
      expect(merged.error?.code).toBe(NOT_ALLOWED)
      expect(await readStoredSettings(SPEC_BOARD_ID)).toMatchObject({
        showSubtitle: true,
      })
    })
  }
})
