/**
 * Column Drag & Drop E2E Tests: the drop zones of a dragged column
 *
 * PRD Section 10.3 - Column Drag & Drop
 *
 * Structure:
 * - 10.3.2 NewRowDropZone（新Row作成）
 * - 10.3.3 ColumnInsertZone（空スロット挿入）
 * - Column positions in the database
 *
 * Not in kanban-dnd/, on purpose: Playwright gives each shard of CI a run of
 * files in the order of their paths. Beside column-dnd.spec.ts all column
 * drags were in one shard, which took 473 s where the others took 222 to 329
 * (#429).
 *
 * @see Spec/PRD.md Section 10.3
 * @see e2e/helpers/board-at-rest.ts for the board at rest before and after a drag
 * @see e2e/helpers/cdp-drag.ts for CDP drag helper implementation
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  dropOnBoard,
  getColumnTitles,
  getGridPositions,
  moveColumnToNewRow,
  openBoardWithResetColumns,
  swapColumns,
} from '../helpers/board-at-rest'
import {
  cdpColumnToInsertZone,
  cdpColumnToNewRowDragAndDrop,
} from '../helpers/cdp-drag'
import {
  querySingle,
  resetStatusListPositions,
  STATUS_IDS,
} from '../helpers/db-query'

/**
 * Picks up the column "Pending" by its title and holds it 150px lower, over
 * its own cell and no drop zone.
 *
 * @param page - The board page, with the columns at rest.
 * @returns Where the pointer holds the column.
 * @example
 * const lifted = await liftPendingColumn(page)
 */
async function liftPendingColumn(
  page: Page,
): Promise<{ x: number; y: number }> {
  const title = page
    .getByTestId(`sortable-column-${STATUS_IDS.pending}`)
    .getByRole('heading', { name: 'Pending' })
  // hover waits until the title stands still and puts the mouse on it
  await title.hover()
  const box = await title.boundingBox()
  if (!box) throw new Error('the column title is not on the page')
  const lifted = { x: box.x + box.width / 2, y: box.y + 150 }
  await page.mouse.down()
  await page.mouse.move(lifted.x, lifted.y, { steps: 10 })
  return lifted
}

/**
 * Moves the pointer to the middle of a drop zone. Measures the zone now and
 * not before the lift: a lifted column moves the rows below it.
 *
 * @param page - The board page, with a column in the air.
 * @param zone - The drop zone.
 * @example
 * await moveOnto(page, page.getByLabel('Insert column at row 1, column 3'))
 */
async function moveOnto(page: Page, zone: Locator): Promise<void> {
  const box = await zone.boundingBox()
  if (!box) throw new Error('the drop zone is not on the page')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 10,
  })
}

test.describe('10.3 Column Drag & Drop', () => {
  // Five columns are 280px each. In the default 1280px window the ones on
  // the right are past the viewport, so a press there never starts and a
  // release there never lands. This window holds every column and the new-row
  // zone.
  test.use({
    storageState: 'e2e/.auth/user.json',
    viewport: { width: 1920, height: 2000 },
  })

  // Reset column positions before each test to ensure clean state (real DB persists mutations)
  test.beforeEach(async () => {
    await resetStatusListPositions()
  })

  // The files that run after this one in the shard expect the columns of the seed
  test.afterAll(async () => {
    await resetStatusListPositions()
  })

  /**
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   * 10.3.2 NewRowDropZone（新Row作成）
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Diagram:
   * Row 0: [ A ] [ B ] [ C ] [ D ]
   *                     ↓ drag down
   *          ┌─────────────────────────────┐
   *          │ Drop column to create row   │  ← NewRowDropZone
   *          └─────────────────────────────┘
   *                     ↓
   * Row 0: [ A ] [ B ] [ D ]
   * Row 1: [ C ]                           ← 新Row作成
   *
   * | 項目          | 値                               |
   * | ------------- | -------------------------------- |
   * | 実装状態      | ✅ 実装済み                      |
   * | E2Eカバー     | ✅ カバー済み                    |
   * | Server Action | `updateStatusListPosition()`     |
   * | CDP Helper    | `cdpColumnToNewRowDragAndDrop()` |
   */
  test.describe('10.3.2 NewRowDropZone（新Row作成）', () => {
    /**
     * Verify NewRowDropZone appears during column drag.
     *
     * The drop zone with text "Drop column here to create new row"
     * should appear at the bottom of the grid when dragging a column.
     */
    test('should show NewRowDropZone during column drag', async ({ page }) => {
      await openBoardWithResetColumns(page)

      const client = await page.context().newCDPSession(page)

      try {
        const columnElement = page.locator(
          `[data-testid="sortable-column-${STATUS_IDS.pending}"]`,
        )
        await columnElement.waitFor({ state: 'visible' })
        const box = await columnElement.boundingBox()
        if (!box) throw new Error('Column not visible')

        const sourceX = Math.round(box.x + box.width / 2)
        const sourceY = Math.round(box.y + 30)

        // Initiate drag
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: sourceX,
          y: sourceY,
          button: 'none',
          buttons: 0,
        })

        await client.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: sourceX,
          y: sourceY,
          button: 'left',
          clickCount: 1,
          buttons: 1,
        })

        // Move down to trigger drop zone visibility
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: sourceX,
          y: sourceY + 150,
          button: 'left',
          buttons: 1,
        })

        await expect(columnElement).toHaveCSS('opacity', '0.5')
        await expect(
          page.getByText('Drop column here to create new row'),
        ).toBeVisible()

        // Check for NewRowDropZone text
        const dropZoneText = await page.evaluate(() => {
          const elements = Array.from(
            document.querySelectorAll('[class*="border-dashed"]'),
          )
          for (const el of elements) {
            const text = el.textContent || ''
            if (
              text.includes('Drop column') ||
              text.includes('create new row')
            ) {
              return text
            }
          }
          return null
        })

        // Verify drop zone appears during drag
        expect(dropZoneText).not.toBeNull()
        expect(dropZoneText).toContain('new row')

        // Release drag
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: sourceX,
          y: sourceY + 150,
          button: 'left',
          clickCount: 1,
          buttons: 0,
        })
      } finally {
        await client.detach()
      }
    })

    // Value: protects=Escape during a column drag puts the board back as it was; fails_when=a cancelled drag reaches no handler of the board, which then stays in the state of a column drag and keeps its drop zones; why_new=no test cancelled a drag; seam=the board page in a browser with a real mouse and keyboard; no_claim=a cancelled card drag, which leaves nothing on screen
    test('takes the drop zone away when Escape cancels a column drag', async ({
      page,
    }) => {
      // Arrange
      await openBoardWithResetColumns(page)
      const column = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
      const title = column.getByRole('heading', { name: 'Pending' })
      const newRowZone = page.getByText('Drop column here to create new row')
      // hover waits until the header stands still and puts the mouse on it
      await title.hover()
      const box = await title.boundingBox()
      if (!box) throw new Error('the column title is not on the page')
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, box.y + 150, { steps: 10 })
      await expect(newRowZone).toBeVisible()

      // Act
      await page.keyboard.press('Escape')

      // Assert
      await expect(newRowZone).toBeHidden()
      await expect(column).toHaveCSS('opacity', '1')
      await page.mouse.up()
    })

    /**
     * Test dropping a column to create a new row with verified grid position change.
     *
     * Simulates dragging a column to the NewRowDropZone at the bottom
     * of the grid, which should move the column to a new row (gridRow: 2).
     *
     * @slow This test uses CDP which has higher overhead
     */
    test('should drop column to new row via NewRowDropZone @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Read initial positions
      const initialPositions = await getGridPositions(page)

      // Verify all 5 columns exist
      expect(Object.keys(initialPositions).length).toBe(5)

      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 35,
        stepDelay: 45,
        dropDelay: 400,
      })

      const newPositions = await getGridPositions(page)

      expect(newPositions[STATUS_IDS.pending]?.gridRow).toBe(1)
      expect(newPositions[STATUS_IDS.planning]?.gridRow).toBe(1)
      expect(newPositions[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)
      expect(newPositions[STATUS_IDS.focusDevelopment]?.gridCol).toBe(1) // First column in new row

      const titles = await getColumnTitles(page)
      expect(titles.length).toBe(5)
    })

    /**
     * Verify remaining columns stay in original row after NewRowDropZone drop.
     *
     * When one column moves to a new row, the remaining columns
     * should maintain their positions in row 1.
     *
     * @slow Uses CDP drag operations
     */
    test('should keep remaining columns in original row after drop @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Move Focus Development to new row
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 28,
        stepDelay: 40,
        dropDelay: 350,
      })

      const newPositions = await getGridPositions(page)

      expect(newPositions[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)
      expect(newPositions[STATUS_IDS.pending]?.gridRow).toBe(1)
      expect(newPositions[STATUS_IDS.planning]?.gridRow).toBe(1)
      expect(newPositions[STATUS_IDS.mvpRelease]?.gridRow).toBe(1)
      expect(newPositions[STATUS_IDS.productionRelease]?.gridRow).toBe(1)

      // All columns should exist
      expect(Object.keys(newPositions).length).toBe(5)
    })

    /**
     * Verify grid template updates after NewRowDropZone drop.
     *
     * After successfully dropping a column to create a new row,
     * the grid template should include multiple rows.
     */
    test('should update grid template for multi-row layout', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Get initial grid info
      const initialGridInfo = await page.evaluate(() => {
        const grid = document.querySelector('.grid.gap-4.pb-4')
        if (!grid) return null

        const style = grid.getAttribute('style') || ''
        const rowMatch = style.match(/grid-template-rows:\s*([^;]+)/)
        const colMatch = style.match(/grid-template-columns:\s*([^;]+)/)

        return {
          hasGridTemplateRows: !!rowMatch,
          hasGridTemplateColumns: !!colMatch,
          templateRows: rowMatch ? rowMatch[1] : null,
        }
      })

      expect(initialGridInfo).not.toBeNull()
      expect(initialGridInfo?.hasGridTemplateColumns).toBe(true)

      // Perform drop
      await moveColumnToNewRow(page, STATUS_IDS.planning, {
        steps: 28,
        stepDelay: 40,
        dropDelay: 350,
      })

      const newGridInfo = await page.evaluate(() => {
        const grid = document.querySelector('.grid.gap-4.pb-4')
        if (!grid) return null

        const style = grid.getAttribute('style') || ''
        const rowMatch = style.match(/grid-template-rows:\s*([^;]+)/)

        return {
          hasGridTemplateRows: !!rowMatch,
          templateRows: rowMatch ? rowMatch[1] : null,
        }
      })

      expect(newGridInfo).not.toBeNull()
      expect(newGridInfo?.templateRows).not.toBe(initialGridInfo?.templateRows)
      const positions = await getGridPositions(page)
      expect(positions[STATUS_IDS.planning]?.gridRow).toBe(2)
    })

    // Value: protects=the zone for a new row says and shows that a column can be dropped on it, only while the pointer holds a column over it; fails_when=NewRowDropZone ignores isOver, or the board no longer reports the zone under the pointer; seam=the board page in a browser with a real mouse; no_claim=the colors of the zone in each theme
    test('should show visual feedback on NewRowDropZone hover', async ({
      page,
    }) => {
      // Arrange: a column in the air, not over the zone yet
      await openBoardWithResetColumns(page)
      const column = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
      const zone = page.getByText(/create new row/)
      const lifted = await liftPendingColumn(page)
      await expect(column).toHaveCSS('opacity', '0.5')
      await expect(zone).toBeVisible()
      await expect(zone).toHaveText('Drop column here to create new row')
      await expect(zone).toHaveCSS('scale', 'none')

      // Act
      await moveOnto(page, zone)

      // Assert: the zone says what a drop does, and grows
      await expect(zone).toHaveText('✓ Drop to create new row')
      await expect(zone).toHaveCSS('scale', '1.02')

      // Act: away from the zone again
      await page.mouse.move(lifted.x, lifted.y, { steps: 10 })

      // Assert
      await expect(zone).toHaveText('Drop column here to create new row')
      await expect(zone).toHaveCSS('scale', 'none')
      await page.mouse.up()
    })

    /**
     * Test NewRowDropZone with different columns.
     *
     * Verifies that any column can be moved to a new row,
     * not just specific columns.
     *
     * @slow Uses CDP drag operations
     */
    test('should work with any column (MVP Release to new row) @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Move MVP Release to new row
      await moveColumnToNewRow(page, STATUS_IDS.mvpRelease, {
        steps: 30,
        stepDelay: 40,
        dropDelay: 400,
      })

      const newPositions = await getGridPositions(page)

      expect(newPositions[STATUS_IDS.mvpRelease]?.gridRow).toBe(2)
      expect(newPositions[STATUS_IDS.mvpRelease]?.gridCol).toBe(1)

      // All columns should exist
      const titles = await getColumnTitles(page)
      expect(titles).toContain('MVP Release')
      expect(titles.length).toBe(5)
    })
  })

  /**
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   * 10.3.3 ColumnInsertZone（空スロット挿入）
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Diagram:
   * Row 0: [ A ] [   ] [ B ] [ C ]
   *                ↑
   *          drag A → empty slot
   *                ↓
   * Row 0: [   ] [ A ] [ B ] [ C ]    (後続カラムは右シフト)
   *
   * | 項目          | 値                                 |
   * | ------------- | ---------------------------------- |
   * | 実装状態      | ✅ 実装済み                        |
   * | E2Eカバー     | ✅ カバー済み                      |
   * | Server Action | `batchUpdateStatusListPositions()` |
   * | CDP Helper    | `cdpColumnToInsertZone()`          |
   *
   * @remarks
   * - ColumnInsertZone uses COLUMN_INSERT_DROP_TYPE = 'column-insert'
   * - aria-label format: "Insert column at row X, column Y"
   * - handleDragEnd in KanbanBoard processes insert with shift logic
   *
   * @see components/Board/ColumnInsertZone.tsx
   */
  test.describe('10.3.3 ColumnInsertZone（空スロット挿入）', () => {
    /**
     * Test: Verify ColumnInsertZone appears when empty slot exists in grid.
     *
     * Pre-condition: All 5 columns in row 0 (no empty slots)
     * Action: Move status-3 to row 1 via NewRowDropZone
     * Expected: Empty slot appears at row 0, col 3
     *
     * @slow Uses CDP drag operations
     */
    test('should display ColumnInsertZone at empty grid positions @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Read initial positions
      const initialPositions = await getGridPositions(page)

      // Verify all 5 columns exist
      expect(Object.keys(initialPositions).length).toBe(5)

      // Move Focus Development to NewRowDropZone to create empty slot
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterMove = await getGridPositions(page)
      expect(positionsAfterMove[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)

      // Now verify ColumnInsertZone appears during column drag
      const client = await page.context().newCDPSession(page)

      try {
        const columnElement = page.locator(
          `[data-testid="sortable-column-${STATUS_IDS.pending}"]`,
        )
        await columnElement.waitFor({ state: 'visible' })
        const box = await columnElement.boundingBox()
        if (!box) throw new Error('Column not visible')

        const sourceX = Math.round(box.x + box.width / 2)
        const sourceY = Math.round(box.y + 30)

        // Initiate drag
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: sourceX,
          y: sourceY,
          button: 'none',
          buttons: 0,
        })
        await client.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: sourceX,
          y: sourceY,
          button: 'left',
          clickCount: 1,
          buttons: 1,
        })
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: sourceX + 100,
          y: sourceY,
          button: 'left',
          buttons: 1,
        })
        await expect(columnElement).toHaveCSS('opacity', '0.5')
        await expect(page.getByLabel(/^Insert column/).first()).toBeVisible()

        // Check for ColumnInsertZone with aria-label
        const insertZoneVisible = await page.evaluate(() => {
          const zones = document.querySelectorAll(
            '[aria-label*="Insert column"]',
          )
          return zones.length > 0
        })
        expect(insertZoneVisible).toBe(true)

        // Release drag
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: sourceX + 100,
          y: sourceY,
          button: 'left',
          clickCount: 1,
          buttons: 0,
        })
      } finally {
        await client.detach()
      }

      // Verify all columns still exist
      const titles = await getColumnTitles(page)
      expect(titles).toContain('Pending')
      expect(titles).toContain('Focus Development')
    })

    /**
     * Test: Insert column into empty grid slot.
     *
     * Pre-condition: Create empty slot by moving column to row 1
     * Action: Drag status-1 to the empty slot
     * Expected: status-1 moves to the empty position
     *
     * @slow Uses multiple CDP drag operations
     */
    test('should insert column into empty grid slot @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Step 1: Create empty slot by moving Focus Development to row 1
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)

      // Step 2: Insert Pending into the empty slot at row 0, column 2
      await dropOnBoard(
        page,
        `sortable-column-${STATUS_IDS.pending}`,
        async () =>
          cdpColumnToInsertZone(page, STATUS_IDS.pending, 0, 2, {
            steps: 20,
            stepDelay: 45,
            dropDelay: 250,
          }),
      )

      const positionsAfterInsert = await getGridPositions(page)
      expect(positionsAfterInsert[STATUS_IDS.pending]?.gridRow).toBe(1)
      expect(positionsAfterInsert[STATUS_IDS.pending]?.gridCol).toBe(3)

      // All columns should still exist
      const titles = await getColumnTitles(page)
      expect(titles).toContain('Pending')
      expect(titles).toContain('Planning')
      expect(titles).toContain('Focus Development')
      expect(titles).toContain('MVP Release')
      expect(titles).toContain('Production Release')
    })

    /**
     * Test: Verify grid structure remains valid after insert operations.
     */
    test('should maintain valid grid structure after operations @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const initialGrid = await page.evaluate(() => {
        const grid = document.querySelector('.grid.gap-4.pb-4')
        if (!grid) return null

        const style = grid.getAttribute('style')
        const columns = document.querySelectorAll(
          '[data-testid^="sortable-column-"]',
        )

        return {
          gridStyle: style,
          columnCount: columns.length,
          hasGridTemplateColumns: style?.includes('grid-template-columns'),
          hasGridTemplateRows: style?.includes('grid-template-rows'),
        }
      })

      expect(initialGrid).not.toBeNull()
      expect(initialGrid?.columnCount).toBe(5)
      expect(initialGrid?.hasGridTemplateColumns).toBe(true)
      expect(initialGrid?.hasGridTemplateRows).toBe(true)

      const before = await getGridPositions(page)

      // Perform column drag to test grid stability
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.planning, {
        steps: 15,
        stepDelay: 35,
        dropDelay: 200,
      })

      const postDragGrid = await page.evaluate(() => {
        const grid = document.querySelector('.grid.gap-4.pb-4')
        if (!grid) return null

        const columns = document.querySelectorAll(
          '[data-testid^="sortable-column-"]',
        )
        return {
          columnCount: columns.length,
          allHaveGridPosition: Array.from(columns).every((col) => {
            const style = (col as HTMLElement).style
            return style.gridRow && style.gridColumn
          }),
        }
      })

      expect(postDragGrid?.columnCount).toBe(5)
      expect(postDragGrid?.allHaveGridPosition).toBe(true)
      const after = await getGridPositions(page)
      expect(after[STATUS_IDS.pending]).not.toEqual(before[STATUS_IDS.pending])
    })

    // Value: protects=an empty cell says and shows that a column can be dropped into it, only while the pointer holds a column over it; fails_when=ColumnInsertZone ignores isOver, or the board no longer reports the cell under the pointer; seam=the board page in a browser with a real mouse; no_claim=the colors of the cell in each theme
    test('should show visual feedback on ColumnInsertZone hover', async ({
      page,
    }) => {
      // Arrange: the third cell of the first row is empty, and a column is in
      // the air, not over that cell yet
      await openBoardWithResetColumns(page)
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })
      const positions = await getGridPositions(page)
      expect(positions[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)
      const column = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
      const zone = page.getByLabel('Insert column at row 1, column 3')
      const lifted = await liftPendingColumn(page)
      await expect(column).toHaveCSS('opacity', '0.5')
      await expect(zone).toBeVisible()
      await expect(zone).toHaveText('Empty slot')
      await expect(zone).toHaveCSS('scale', 'none')

      // Act
      await moveOnto(page, zone)

      // Assert: the cell says what a drop does, and grows
      await expect(zone).toHaveText('Drop here to insert')
      await expect(zone).toHaveCSS('scale', '1.05')

      // Act: away from the cell again
      await page.mouse.move(lifted.x, lifted.y, { steps: 10 })

      // Assert
      await expect(zone).toHaveText('Empty slot')
      await expect(zone).toHaveCSS('scale', 'none')
      await page.mouse.up()
    })

    /**
     * Test: Verify batchUpdateStatusListPositions is called for multi-column shifts.
     *
     * @slow Complex grid manipulation test
     */
    test('should handle column shift when inserting at occupied position @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const initialPositions = await getGridPositions(page)

      // Verify all 5 columns exist with valid positions
      expect(Object.keys(initialPositions).length).toBe(5)
      Object.values(initialPositions).forEach((pos) => {
        expect(pos.gridRow).toBeGreaterThanOrEqual(1)
        expect(pos.gridCol).toBeGreaterThanOrEqual(1)
      })

      // Perform drag: Move Production Release to position of Planning
      await swapColumns(
        page,
        STATUS_IDS.productionRelease,
        STATUS_IDS.planning,
        {
          steps: 25,
          stepDelay: 40,
          dropDelay: 300,
        },
      )

      const positionsAfterDrag = await getGridPositions(page)

      const allPositionsValid = Object.values(positionsAfterDrag).every(
        (pos) => pos.gridRow >= 1 && pos.gridCol >= 1,
      )
      expect(allPositionsValid).toBe(true)
      expect(Object.keys(positionsAfterDrag).length).toBe(5)
      expect(positionsAfterDrag[STATUS_IDS.productionRelease]).toEqual(
        initialPositions[STATUS_IDS.planning],
      )
      expect(positionsAfterDrag[STATUS_IDS.planning]).toEqual(
        initialPositions[STATUS_IDS.productionRelease],
      )
    })
  })

  /**
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   * Database Verification Tests
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * Verifies that column position changes are persisted in the database.
   */
  test.describe('Column Position Database Verification', () => {
    /**
     * Verify column grid_row and grid_col are persisted in database after move.
     * Uses NewRowDropZone to create a multi-row layout.
     */
    test('should verify column grid position is persisted in database @slow', async ({
      page,
    }) => {
      // Use status-3 (Focus Development) for this test
      const statusId = STATUS_IDS.focusDevelopment

      // Get initial state from database
      const statusBefore = await querySingle<{
        grid_row: number
        grid_col: number
      }>('statuslist', { id: statusId })
      expect(statusBefore).not.toBeNull()
      const initialRow = statusBefore?.grid_row

      await openBoardWithResetColumns(page)

      // Move Focus Development to a new row via NewRowDropZone
      await cdpColumnToNewRowDragAndDrop(page, STATUS_IDS.focusDevelopment, 1, {
        steps: 30,
        stepDelay: 40,
        dropDelay: 350,
      })

      await expect(async () => {
        const statusAfter = await querySingle<{
          grid_row: number
          grid_col: number
        }>('statuslist', { id: statusId })
        expect(statusAfter).not.toBeNull()
        expect(statusAfter?.grid_row).not.toBe(initialRow)
        // First column in the newly created row uses zero-indexed DB coordinates.
        expect(statusAfter?.grid_col).toBe(0)
      }).toPass({ timeout: 10000 })
    })
  })
})
