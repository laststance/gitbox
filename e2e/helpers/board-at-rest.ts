/**
 * The board before and after a drag.
 *
 * A drag needs a board whose columns and cards have their listeners, and an
 * assertion after it needs a board on which nothing moves and nothing is being
 * saved. These functions wait for those states, so a spec waits for no fixed
 * time. The drags are in cdp-drag.ts.
 */

import { expect, type Page, type Response } from '@playwright/test'

import { cdpColumnDragAndDrop, cdpColumnToNewRowDragAndDrop } from './cdp-drag'
import { BOARD_IDS } from './db-query'

/** Steps and pauses of a drag. */
type DragOptions = Parameters<typeof cdpColumnDragAndDrop>[3]

/** Longer than a save takes on a busy machine, shorter than a test may take. */
const SAVE_ANSWER_TIMEOUT_MS = 15_000

/** Columns the seed gives the test board. */
const SEED_COLUMN_COUNT = 5

/** A column by what it is called and where it stands, CSS 1-indexed. */
interface PlacedColumn {
  title: string
  gridRow: number
  gridCol: number
}

/** The columns as `resetStatusListPositions` leaves them: one row. */
const RESET_COLUMNS: PlacedColumn[] = [
  { title: 'Pending', gridRow: 1, gridCol: 1 },
  { title: 'Planning', gridRow: 1, gridCol: 2 },
  { title: 'Focus Development', gridRow: 1, gridCol: 3 },
  { title: 'MVP Release', gridRow: 1, gridCol: 4 },
  { title: 'Production Release', gridRow: 1, gridCol: 5 },
]

/**
 * Reads the columns that can be dragged.
 *
 * The server and the first render of the browser draw the columns without
 * drag listeners, under the same test ids and in the same cells.
 * `data-column-lane` is on a column that has them.
 */
const readDraggableColumns = async (page: Page): Promise<PlacedColumn[]> =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[data-column-lane]'),
    ).map((column) => ({
      title: column.querySelector('h2')?.textContent?.trim() ?? '',
      gridRow: parseInt(column.style.gridRow),
      gridCol: parseInt(column.style.gridColumn),
    })),
  )

/**
 * Opens the test board and waits until its columns and cards can be dragged.
 *
 * Counts in the page and not with a locator: a locator leaves out the copy of
 * the page that React keeps hidden for a moment after streaming, and a spec
 * that reads the page with `page.evaluate` would find every column twice.
 *
 * @param page - The page of the test, signed in.
 * @example
 * await openTestBoard(page)
 */
export async function openTestBoard(page: Page): Promise<void> {
  await page.goto(`/board/${BOARD_IDS.testBoard}`)
  await expect
    .poll(async () => (await readDraggableColumns(page)).length)
    .toBe(SEED_COLUMN_COUNT)
  await expectNothingMoves(page)
}

/**
 * Opens the test board after `resetStatusListPositions`. Fails when the server
 * sends columns from before the reset.
 *
 * @param page - The page of the test, signed in.
 * @example
 * test.beforeEach(async () => resetStatusListPositions())
 * // in the test
 * await openBoardWithResetColumns(page)
 */
export async function openBoardWithResetColumns(page: Page): Promise<void> {
  await openTestBoard(page)
  expect(await readDraggableColumns(page)).toEqual(RESET_COLUMNS)
}

/** Waits until no transition and no drop animation runs on the board. */
async function expectNothingMoves(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      page
        .getByTestId('board-frame')
        .evaluate((frame) => frame.getAnimations({ subtree: true }).length),
    )
    .toBe(0)
}

/**
 * Waits until the server has answered a save of the board, to the end of the
 * answer: its first bytes do not say yet whether the save was refused. Every
 * save of a drag is a Server Action. Call it before the release and await it
 * after.
 *
 * @param page - The board page.
 * @returns Settles with the answer. Rejects after 15 seconds: the drop changed
 *   nothing, so nothing was sent.
 * @example
 * await Promise.all([waitForBoardSave(page), release()])
 */
export const waitForBoardSave = async (page: Page): Promise<Response> => {
  const answer = await page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.request().headers()['next-action'] !== undefined,
    { timeout: SAVE_ANSWER_TIMEOUT_MS },
  )
  await answer.finished()
  return answer
}

/**
 * Runs a drag that changes the board, and waits until it is over: the server
 * has answered the save, and what was dragged lies in its place. A save the
 * server refuses has put it back by then, so what a test reads afterwards is
 * what stays.
 *
 * @param page - The board page.
 * @param testId - Test id of the column or the card that is dragged.
 * @param drag - Drags and releases it.
 * @example
 * await dropOnBoard(page, `repo-card-${CARD_IDS.card1}`, async () =>
 *   cdpCardToColumnDragAndDrop(page, CARD_IDS.card1, STATUS_IDS.mvpRelease),
 * )
 */
export async function dropOnBoard(
  page: Page,
  testId: string,
  drag: () => Promise<void>,
): Promise<void> {
  await Promise.all([waitForBoardSave(page), drag()])
  const dragged = page.getByTestId(testId)
  // A card that changes its column is there twice until the old one has faded
  await expect(dragged).toHaveCount(1)
  // Half of it while it is dragged, and none while its copy flies to its place
  await expect(dragged).toHaveCSS('opacity', '1')
  await expectNothingMoves(page)
}

/**
 * Drags a column onto another, and waits until the board is at rest
 * ({@link dropOnBoard}).
 *
 * @param page - The board page.
 * @param sourceId - Status list id of the column that is dragged.
 * @param targetId - Status list id of the column it changes places with.
 * @param options - Steps and pauses of the drag.
 * @example
 * await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.planning, { steps: 20 })
 */
export const swapColumns = async (
  page: Page,
  sourceId: string,
  targetId: string,
  options?: DragOptions,
): Promise<void> =>
  dropOnBoard(page, `sortable-column-${sourceId}`, async () =>
    cdpColumnDragAndDrop(page, sourceId, targetId, options),
  )

/**
 * Drags a column to the zone for a new row, and waits until the board is at
 * rest ({@link dropOnBoard}).
 *
 * @param page - The board page.
 * @param columnId - Status list id of the column.
 * @param options - Steps and pauses of the drag.
 * @example
 * await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, { steps: 25 })
 */
export const moveColumnToNewRow = async (
  page: Page,
  columnId: string,
  options?: DragOptions,
): Promise<void> =>
  dropOnBoard(page, `sortable-column-${columnId}`, async () =>
    cdpColumnToNewRowDragAndDrop(page, columnId, 1, options),
  )

/**
 * The cell of each column, by status list id.
 *
 * @param page - The board page.
 * @returns `gridRow` and `gridCol`, CSS 1-indexed.
 * @example
 * (await getGridPositions(page))[STATUS_IDS.pending] // => { gridRow: 1, gridCol: 1 }
 */
export const getGridPositions = async (
  page: Page,
): Promise<Record<string, { gridRow: number; gridCol: number }>> =>
  page.evaluate(() => {
    const columns = document.querySelectorAll<HTMLElement>(
      '[data-testid^="sortable-column-"]',
    )
    const positions: Record<string, { gridRow: number; gridCol: number }> = {}
    columns.forEach((column) => {
      const statusId =
        column.getAttribute('data-testid')?.replace('sortable-column-', '') ??
        ''
      positions[statusId] = {
        gridRow: parseInt(column.style.gridRow) || 0,
        gridCol: parseInt(column.style.gridColumn) || 0,
      }
    })
    return positions
  })

/**
 * The titles of the columns, in the order of the page.
 *
 * @param page - The board page.
 * @returns One title for each column.
 * @example
 * await getColumnTitles(page) // => ['Pending', 'Planning', …]
 */
export const getColumnTitles = async (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Array.from(
      document.querySelectorAll('[data-testid^="sortable-column-"] h2'),
    )
      .map((heading) => heading.textContent?.trim() ?? '')
      .filter(Boolean),
  )
