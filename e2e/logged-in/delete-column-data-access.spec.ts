/**
 * Delete Column Data Access E2E Tests
 *
 * What the database itself does when a column is deleted, asked directly
 * through the REST API the way any signed-in browser can.
 *
 * `delete_status_list(p_status_list_id, p_board_id)` checks and deletes in one
 * transaction, so two tabs that each delete one of two columns leave one of
 * them (issue #451). The unit tests of the server action replace this function
 * with a stub; only a real database can show that the second call waits, and
 * whose columns go.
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

/** Name of every board this spec creates; they are deleted by it. */
const SPEC_BOARD_NAME = 'Data access: delete column'

/** Boards on which two changes run at once, so that some of them overlap. */
const RACED_BOARDS = 10

/** Cards of a column whose deletion is still running when the next call comes. */
const CARDS_OF_A_SLOW_COLUMN = 90

/** The board does not exist, or is not the caller's. */
const NO_BOARD_FOUND = 'P0002'
/** The caller may not execute the function. */
const NOT_ALLOWED = '42501'

/** A column of a board this spec creates. */
interface SpecColumn {
  name: string
  grid_row: number
  grid_col: number
}

/** Take away the boards of this spec, also after an interrupted run. */
async function removeSpecBoards(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('board')
    .delete()
    .eq('name', SPEC_BOARD_NAME)
  if (error) throw new Error(`removeSpecBoards failed: ${error.message}`)
}

/**
 * Create a board of the test user with these columns.
 * @param columns - Its columns; `order` is their place in the list.
 * @returns The id of the board, and the id of each column by its name.
 */
async function insertSpecBoard(
  columns: SpecColumn[],
): Promise<{ boardId: string; columnIds: Record<string, string> }> {
  const admin = createServiceRoleSupabaseClient()
  const board = await admin
    .from('board')
    .insert({ user_id: TEST_USER_ID, name: SPEC_BOARD_NAME })
    .select('id')
    .single()
  if (board.error) throw new Error(`insert board: ${board.error.message}`)
  const boardId: string = board.data.id
  const stored = await admin
    .from('statuslist')
    .insert(
      columns.map((column, order) => ({ ...column, order, board_id: boardId })),
    )
    .select('id, name')
  if (stored.error) throw new Error(`insert columns: ${stored.error.message}`)
  return {
    boardId,
    columnIds: Object.fromEntries(
      stored.data.map((column) => [column.name, column.id]),
    ),
  }
}

/**
 * The stored columns of a board, whoever owns it.
 * @param boardId - The board to read.
 * @returns Name and place of each column, by name.
 */
async function readStoredColumns(boardId: string) {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('statuslist')
    .select('name, order, grid_row, grid_col')
    .eq('board_id', boardId)
    .order('name')
  if (error) throw new Error(`readStoredColumns failed: ${error.message}`)
  return data
}

test.describe('Delete column data access', () => {
  test.beforeEach(removeSpecBoards)
  test.afterEach(removeSpecBoards)

  test('two columns that are deleted at the same moment leave one of them on the board', async () => {
    // Arrange: ten boards, so that the calls overlap on some for certain
    const user = createTestUserSupabaseClient()
    const boards = await Promise.all(
      Array.from({ length: RACED_BOARDS }, async () =>
        insertSpecBoard([
          { name: 'First', grid_row: 0, grid_col: 0 },
          { name: 'Second', grid_row: 0, grid_col: 1 },
        ]),
      ),
    )

    // Act
    const answers = await Promise.all(
      boards.map(async ({ boardId, columnIds }) =>
        Promise.all(
          ['First', 'Second'].map(async (name) =>
            user.rpc('delete_status_list', {
              p_status_list_id: columnIds[name],
              p_board_id: boardId,
            }),
          ),
        ),
      ),
    )

    // Assert: of each two calls one deletes and one is refused
    for (const pair of answers) {
      expect(pair.map((answer) => answer.error)).toEqual([null, null])
      expect(pair.map((answer) => answer.data).toSorted()).toEqual([
        false,
        true,
      ])
    }
    const columnsLeft = await Promise.all(
      boards.map(async ({ boardId }) => readStoredColumns(boardId)),
    )
    expect(columnsLeft.map((columns) => columns.length)).toEqual(
      Array.from({ length: RACED_BOARDS }, () => 1),
    )
  })

  test('the column that is left alone moves to the first cell', async () => {
    // Arrange
    const { boardId, columnIds } = await insertSpecBoard([
      { name: 'Gone', grid_row: 0, grid_col: 0 },
      { name: 'Left', grid_row: 1, grid_col: 3 },
    ])

    // Act
    const deleted = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      { p_status_list_id: columnIds['Gone'], p_board_id: boardId },
    )

    // Assert
    expect(deleted.error).toBeNull()
    expect(deleted.data).toBe(true)
    expect(await readStoredColumns(boardId)).toEqual([
      { name: 'Left', order: 0, grid_row: 0, grid_col: 0 },
    ])
  })

  test('two columns that are left stay where they are', async () => {
    // Arrange
    const { boardId, columnIds } = await insertSpecBoard([
      { name: 'Gone', grid_row: 0, grid_col: 0 },
      { name: 'Left', grid_row: 0, grid_col: 1 },
      { name: 'Left below', grid_row: 1, grid_col: 2 },
    ])

    // Act
    const deleted = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      { p_status_list_id: columnIds['Gone'], p_board_id: boardId },
    )

    // Assert
    expect(deleted.error).toBeNull()
    expect(deleted.data).toBe(true)
    expect(await readStoredColumns(boardId)).toEqual([
      { name: 'Left', order: 1, grid_row: 0, grid_col: 1 },
      { name: 'Left below', order: 2, grid_row: 1, grid_col: 2 },
    ])
  })

  test('a column that is added while another one is deleted keeps a cell of its own', async () => {
    // Arrange: the deletion takes a while, because the column holds cards
    const admin = createServiceRoleSupabaseClient()
    const user = createTestUserSupabaseClient()
    const boards = await Promise.all(
      Array.from({ length: RACED_BOARDS }, async () =>
        insertSpecBoard([
          { name: 'Gone', grid_row: 0, grid_col: 0 },
          { name: 'Left', grid_row: 0, grid_col: 1 },
        ]),
      ),
    )
    const cards = await admin.from('repocard').insert(
      boards.flatMap(({ boardId, columnIds }, boardIndex) =>
        Array.from({ length: CARDS_OF_A_SLOW_COLUMN }, (_, order) => ({
          board_id: boardId,
          status_id: columnIds['Gone'],
          repo_owner: 'delete-column-spec',
          repo_name: `board-${boardIndex}-card-${order}`,
          order,
        })),
      ),
    )
    expect(cards.error).toBeNull()

    // Act
    const answers = await Promise.all(
      boards.flatMap(({ boardId, columnIds }) => [
        user.rpc('delete_status_list', {
          p_status_list_id: columnIds['Gone'],
          p_board_id: boardId,
        }),
        user.from('statuslist').insert({
          board_id: boardId,
          name: 'New',
          order: 2,
          grid_row: 0,
          grid_col: 2,
        }),
      ]),
    )

    // Assert
    expect(answers.filter(({ error }) => error !== null)).toEqual([])
    for (const { boardId } of boards) {
      expect(await readStoredColumns(boardId)).toContainEqual({
        name: 'New',
        order: 2,
        grid_row: 0,
        grid_col: 2,
      })
    }
  })

  test('the cards of the column go with it, those of the other column stay', async () => {
    // Arrange
    const admin = createServiceRoleSupabaseClient()
    const { boardId, columnIds } = await insertSpecBoard([
      { name: 'Gone', grid_row: 0, grid_col: 0 },
      { name: 'Left', grid_row: 0, grid_col: 1 },
    ])
    const cards = await admin.from('repocard').insert(
      ['Gone', 'Left'].map((column) => ({
        board_id: boardId,
        status_id: columnIds[column],
        repo_owner: 'delete-column-spec',
        repo_name: column.toLowerCase(),
        order: 0,
      })),
    )
    expect(cards.error).toBeNull()

    // Act
    const deleted = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      { p_status_list_id: columnIds['Gone'], p_board_id: boardId },
    )

    // Assert
    expect(deleted.error).toBeNull()
    const cardsLeft = await admin
      .from('repocard')
      .select('repo_name')
      .eq('board_id', boardId)
    expect(cardsLeft.data).toEqual([{ repo_name: 'left' }])
  })

  test('the last column of a board is refused and stays where it is', async () => {
    // Arrange
    const { boardId, columnIds } = await insertSpecBoard([
      { name: 'Only', grid_row: 1, grid_col: 2 },
    ])

    // Act
    const refused = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      { p_status_list_id: columnIds['Only'], p_board_id: boardId },
    )

    // Assert: an answer, not an error
    expect(refused.error).toBeNull()
    expect(refused.data).toBe(false)
    expect(await readStoredColumns(boardId)).toEqual([
      { name: 'Only', order: 0, grid_row: 1, grid_col: 2 },
    ])
  })

  test('a column that another tab deleted already counts as deleted', async () => {
    // Arrange
    const user = createTestUserSupabaseClient()
    const { boardId, columnIds } = await insertSpecBoard([
      { name: 'Gone', grid_row: 0, grid_col: 0 },
      { name: 'Left', grid_row: 0, grid_col: 1 },
    ])
    const deletion = {
      p_status_list_id: columnIds['Gone'],
      p_board_id: boardId,
    }
    await user.rpc('delete_status_list', deletion)

    // Act
    const again = await user.rpc('delete_status_list', deletion)

    // Assert
    expect(again.error).toBeNull()
    expect(again.data).toBe(true)
    expect(await readStoredColumns(boardId)).toHaveLength(1)
  })

  test('a column of another board stays when it is named with the wrong board', async () => {
    // Arrange: the only column of its own board
    const named = await insertSpecBoard([
      { name: 'First', grid_row: 0, grid_col: 0 },
      { name: 'Second', grid_row: 0, grid_col: 1 },
    ])
    const other = await insertSpecBoard([
      { name: 'Elsewhere', grid_row: 0, grid_col: 0 },
    ])

    // Act
    const answer = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      {
        p_status_list_id: other.columnIds['Elsewhere'],
        p_board_id: named.boardId,
      },
    )

    // Assert
    expect(answer.error).toBeNull()
    expect(await readStoredColumns(other.boardId)).toHaveLength(1)
    expect(await readStoredColumns(named.boardId)).toHaveLength(2)
  })

  test("another user's board keeps its columns, and the caller is told", async () => {
    // Arrange
    const before = await readStoredColumns(OTHER_USER.boardId)
    const column = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .select('id')
      .eq('board_id', OTHER_USER.boardId)
      .limit(1)
      .single()

    // Act
    const answer = await createTestUserSupabaseClient().rpc(
      'delete_status_list',
      { p_status_list_id: column.data?.id, p_board_id: OTHER_USER.boardId },
    )

    // Assert
    expect(answer.data).toBeNull()
    expect(answer.error?.code).toBe(NO_BOARD_FOUND)
    expect(await readStoredColumns(OTHER_USER.boardId)).toEqual(before)
  })

  for (const { role, createClient } of [
    { role: 'a visitor', createClient: createAnonSupabaseClient },
    { role: 'the service role', createClient: createServiceRoleSupabaseClient },
  ]) {
    test(`${role} may not call the function`, async () => {
      // Arrange
      const { boardId, columnIds } = await insertSpecBoard([
        { name: 'First', grid_row: 0, grid_col: 0 },
        { name: 'Second', grid_row: 0, grid_col: 1 },
      ])

      // Act
      const answer = await createClient().rpc('delete_status_list', {
        p_status_list_id: columnIds['First'],
        p_board_id: boardId,
      })

      // Assert
      expect(answer.error?.code).toBe(NOT_ALLOWED)
      expect(await readStoredColumns(boardId)).toHaveLength(2)
    })
  }
})
