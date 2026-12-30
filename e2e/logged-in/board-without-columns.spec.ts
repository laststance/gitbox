/**
 * Board Without Columns E2E Tests
 *
 * A board is created together with its columns and keeps the last one: the
 * page offers no "Delete Column" for it, and the server refuses it to a tab
 * that does not know yet that the others are gone. A board whose rows went
 * away in another way can take no card, so the next time it is opened the
 * server gives it the five columns of the Software Release preset
 * (`createDefaultStatusLists`, called by `getBoardBundle`). Two repairs at
 * once are `e2e/logged-in/default-columns-once.spec.ts`. How a board with one
 * column looks is `e2e/logged-in/board-card-grid.spec.ts`.
 */

import { test, expect } from '../fixtures/coverage'
import {
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
} from '../helpers/db-query'

/** Name of the board this spec creates; boards of that name are deleted afterwards. */
const BOARD_NAME = 'Board that loses its columns'

/** Delete the boards this spec created, with their columns. */
async function removeBoardsOfThisSpec(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('board')
    .delete()
    .eq('name', BOARD_NAME)
  if (error) {
    throw new Error(`removeBoardsOfThisSpec failed: ${error.message}`)
  }
}

test.describe('Board without columns', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  // Before as well as after: a board left by an interrupted run would be
  // found by name in the assertions
  test.beforeEach(removeBoardsOfThisSpec)
  test.afterEach(removeBoardsOfThisSpec)

  test('keeps its last column when another tab has deleted the others, and shows that it is the last', async ({
    page,
  }) => {
    // Arrange: a page with two columns, one of which is gone by now
    const created = await createTestUserSupabaseClient().rpc(
      'create_board_with_status_lists',
      {
        p_name: BOARD_NAME,
        p_columns: [
          { name: 'First column', color: '#111111' },
          { name: 'Second column', color: '#222222' },
        ],
      },
    )
    expect(created.error).toBeNull()
    const boardId: string = created.data.id
    await page.goto(`/board/${boardId}`)
    await expect(
      page.getByRole('heading', { name: 'Second column', exact: true }),
    ).toBeVisible({ timeout: 15000 })
    const deletedElsewhere = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .delete()
      .eq('board_id', boardId)
      .eq('name', 'First column')
    expect(deletedElsewhere.error).toBeNull()

    // Act
    await page
      .locator('[data-testid^="status-column-"]')
      .filter({ hasText: 'Second column' })
      .getByRole('button', { name: 'Column options' })
      .click()
    await page.getByRole('menuitem', { name: 'Delete Column' }).click()
    await page
      .getByRole('button', { name: 'Delete column Second column' })
      .click()

    // Assert: it says why, and the board is read again
    await expect(page.getByText('A board keeps its last column.')).toBeVisible()
    await expect(page.getByTestId('card-grid')).toBeVisible()
    const storedColumns = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .select('name')
      .eq('board_id', boardId)
    expect(storedColumns.data).toEqual([{ name: 'Second column' }])
  })

  test('keeps one of two columns that two tabs delete at the same moment, and tells the tab that came second', async ({
    page,
    context,
  }) => {
    // Arrange: each tab asks to delete another column of the same board
    const created = await createTestUserSupabaseClient().rpc(
      'create_board_with_status_lists',
      {
        p_name: BOARD_NAME,
        p_columns: [
          { name: 'First column', color: '#111111' },
          { name: 'Second column', color: '#222222' },
        ],
      },
    )
    expect(created.error).toBeNull()
    const boardId: string = created.data.id
    const otherTab = await context.newPage()
    const deletions = [
      { tab: page, column: 'First column' },
      { tab: otherTab, column: 'Second column' },
    ]
    for (const { tab, column } of deletions) {
      await tab.goto(`/board/${boardId}`)
      await tab
        .locator('[data-testid^="status-column-"]')
        .filter({ hasText: column })
        .getByRole('button', { name: 'Column options' })
        .click()
      await tab.getByRole('menuitem', { name: 'Delete Column' }).click()
    }
    // Neither request leaves before the other one is there too
    let requestsHeld = 0
    let sendBoth = (): void => undefined
    const bothArrived = new Promise<void>((resolve) => {
      sendBoth = resolve
    })
    await context.route(`**/board/${boardId}`, async (route) => {
      if (route.request().method() === 'POST' && requestsHeld < 2) {
        requestsHeld += 1
        if (requestsHeld === 2) sendBoth()
        await bothArrived
      }
      await route.continue()
    })

    // Act
    await Promise.all(
      deletions.map(async ({ tab, column }) =>
        tab.getByRole('button', { name: `Delete column ${column}` }).click(),
      ),
    )

    // Assert: both tabs end on the board with the one column that is left
    for (const { tab } of deletions) {
      await expect(tab.getByTestId('card-grid')).toBeVisible()
    }
    const storedColumns = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .select('name')
      .eq('board_id', boardId)
    expect(storedColumns.data).toHaveLength(1)
    const refusals = await Promise.all(
      deletions.map(async ({ tab }) =>
        tab.getByText('A board keeps its last column.').count(),
      ),
    )
    expect(refusals.toSorted()).toEqual([0, 1])
  })

  test('a board whose columns are all gone gets the five default columns when it is opened', async ({
    page,
  }) => {
    // Arrange: a board of the test user whose only column went away
    const created = await createTestUserSupabaseClient().rpc(
      'create_board_with_status_lists',
      {
        p_name: BOARD_NAME,
        p_columns: [{ name: 'Only column', color: '#111111' }],
      },
    )
    expect(created.error).toBeNull()
    const boardId: string = created.data.id
    const removed = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .delete()
      .eq('board_id', boardId)
    expect(removed.error).toBeNull()

    // Act
    await page.goto(`/board/${boardId}`)
    await page.waitForLoadState('networkidle')

    // Assert: the page shows the default columns, and they are stored once
    for (const columnName of [
      'Pending',
      'Planning',
      'Focus Development',
      'MVP Release',
      'Production Release',
    ]) {
      await expect(
        page.getByRole('heading', { name: columnName, exact: true }),
      ).toBeVisible({ timeout: 15000 })
    }
    await expect(
      page.getByRole('heading', { name: 'Only column', exact: true }),
    ).toHaveCount(0)
    const storedColumns = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .select('name, color, order, grid_row, grid_col')
      .eq('board_id', boardId)
      .order('order')
    expect(storedColumns.error).toBeNull()
    expect(storedColumns.data).toEqual([
      { name: 'Pending', color: '#8B7355', order: 0, grid_row: 0, grid_col: 0 },
      {
        name: 'Planning',
        color: '#6B8E23',
        order: 1,
        grid_row: 0,
        grid_col: 1,
      },
      {
        name: 'Focus Development',
        color: '#CD853F',
        order: 2,
        grid_row: 0,
        grid_col: 2,
      },
      {
        name: 'MVP Release',
        color: '#4682B4',
        order: 3,
        grid_row: 0,
        grid_col: 3,
      },
      {
        name: 'Production Release',
        color: '#556B2F',
        order: 4,
        grid_row: 0,
        grid_col: 4,
      },
    ])
  })
})
