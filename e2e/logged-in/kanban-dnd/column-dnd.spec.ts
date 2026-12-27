/**
 * Column Drag & Drop E2E Tests: swaps within a row
 *
 * PRD Section 10.3 - Column Drag & Drop
 *
 * Tests for @dnd-kit column drag operations using CDP (Chrome DevTools Protocol)
 * to press, move in steps and release the mouse.
 *
 * Structure:
 * - 10.3.1 カラムSwap（位置入れ替え）
 * - 10.3.4 同一Row内横移動
 *
 * The other sections are in ../board-column-swap-two-rows.spec.ts (10.3.5,
 * 10.3.6) and ../column-drop-zones.spec.ts (10.3.2, 10.3.3).
 *
 * @see Spec/PRD.md Section 10.3
 * @see e2e/helpers/board-at-rest.ts for the board at rest before and after a drag
 * @see e2e/helpers/cdp-drag.ts for CDP drag helper implementation
 */

import { expect, test } from '../../fixtures/coverage'
import {
  getColumnTitles,
  getGridPositions,
  openBoardWithResetColumns,
  swapColumns,
} from '../../helpers/board-at-rest'
import { resetStatusListPositions, STATUS_IDS } from '../../helpers/db-query'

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
   * 10.3.1 カラムSwap（位置入れ替え）
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Diagram:
   * Row 0: [ A ] [ B ] [ C ]    →    Row 0: [ B ] [ A ] [ C ]
   *          ↓___↑                           (A と B が入れ替え)
   *         drag A → B
   *
   * | 項目          | 値                                                  |
   * | ------------- | --------------------------------------------------- |
   * | 実装状態      | ✅ 実装済み                                         |
   * | E2Eカバー     | ✅ カバー済み                                       |
   * | Server Action | `swapStatusListPositions()`                         |
   * | CDP Helper    | `cdpColumnDragAndDrop()`                            |
   * | 衝突検出      | forgivingCollisionDetection (pointerWithin優先)    |
   */
  test.describe('10.3.1 カラムSwap（位置入れ替え）', () => {
    /**
     * Verify that columns are displayed in expected initial order.
     * This establishes the baseline for drag and drop tests.
     */
    test('should display columns in initial order', async ({ page }) => {
      await openBoardWithResetColumns(page)

      // Verify initial column order by checking visible column titles
      const columnTitles = await page.evaluate(() => {
        const headers = document.querySelectorAll(
          '[data-testid^="sortable-column-"] h2',
        )
        return Array.from(headers).map((h) => h.textContent?.trim())
      })

      // Initial order: Pending, Planning, Focus Development, MVP Release, Production Release
      expect(columnTitles).toContain('Pending')
      expect(columnTitles).toContain('Planning')
      expect(columnTitles).toContain('Focus Development')
    })

    /**
     * Verify that sortable columns have the correct data-testid attributes
     * required for CDP drag operations.
     */
    test('should have correct data-testid attributes on columns', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Check for sortable column wrappers
      const sortableColumns = await page
        .locator('[data-testid^="sortable-column-"]')
        .all()
      expect(sortableColumns.length).toBeGreaterThan(0)

      // Verify at least first column has proper structure
      const firstColumn = page.locator(
        `[data-testid="sortable-column-${STATUS_IDS.pending}"]`,
      )
      await expect(firstColumn).toBeVisible({ timeout: 10000 })
    })

    /**
     * Verifies column grid positions are correctly set up.
     * Each column should have proper gridColumn styles for 2D layout.
     */
    test('should have correct initial column grid positions', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const positions = await getGridPositions(page)

      // Verify all 5 columns have valid, distinct grid positions
      expect(Object.keys(positions).length).toBe(5)

      // Each column should have valid grid position values
      Object.values(positions).forEach((pos) => {
        expect(pos.gridRow).toBeGreaterThanOrEqual(1)
        expect(pos.gridCol).toBeGreaterThanOrEqual(1)
      })

      // Verify all expected columns are present
      expect(positions[STATUS_IDS.pending]).toBeDefined()
      expect(positions[STATUS_IDS.planning]).toBeDefined()
      expect(positions[STATUS_IDS.focusDevelopment]).toBeDefined()
      expect(positions[STATUS_IDS.mvpRelease]).toBeDefined()
      expect(positions[STATUS_IDS.productionRelease]).toBeDefined()
    })

    /**
     * Test column drag and drop using CDP events.
     *
     * This test simulates dragging the "Pending" column (position 0)
     * to the "Focus Development" column's position (position 2).
     *
     * @slow This test uses CDP which has higher overhead
     */
    test('should drag column using CDP events @slow', async ({ page }) => {
      await openBoardWithResetColumns(page)

      // Get initial column order
      const getColumnOrder = async () => {
        return page.evaluate(() => {
          const columns = document.querySelectorAll(
            '[data-testid^="sortable-column-"]',
          )
          return Array.from(columns).map((col) => {
            const testId = col.getAttribute('data-testid')
            const title = col.querySelector('h2')?.textContent?.trim()
            return { testId, title }
          })
        })
      }

      const initialOrder = await getColumnOrder()
      const before = await getGridPositions(page)

      // Verify initial state: Pending should be first
      expect(initialOrder[0]?.title).toBe('Pending')
      expect(initialOrder.length).toBe(5)

      // Perform CDP drag: Move Pending toward Focus Development
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.focusDevelopment, {
        steps: 30,
        stepDelay: 40,
        dropDelay: 300,
      })

      const newOrder = await getColumnOrder()
      const after = await getGridPositions(page)

      // Verify drag completed successfully (no errors, same number of columns)
      expect(newOrder.length).toBe(5)
      // A refused press leaves every column where it started.
      expect(after[STATUS_IDS.pending]).not.toEqual(before[STATUS_IDS.pending])
      await expect(
        page.getByText('Drop column here to create new row'),
      ).toHaveCount(0)
    })

    /**
     * Verifies CDP column drag operation executes without error.
     * @dnd-kit swap detection varies based on exact drag path and timing.
     *
     * @slow This test uses CDP which has higher overhead
     */
    test('should execute column drag operation successfully @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const initialTitles = await getColumnTitles(page)
      const before = await getGridPositions(page)

      expect(initialTitles.length).toBe(5)
      // Verify Pending column exists
      expect(initialTitles).toContain('Pending')

      // Perform column drag: Pending toward Planning
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.planning, {
        steps: 20,
        stepDelay: 50,
        dropDelay: 300,
      })

      const newTitles = await getColumnTitles(page)
      const after = await getGridPositions(page)

      // Verify operation completed (all columns still present)
      expect(newTitles.length).toBe(5)
      // A refused press leaves Pending where it started.
      expect(after[STATUS_IDS.pending]).not.toEqual(before[STATUS_IDS.pending])
    })

    /**
     * Test that column drag shows visual feedback.
     *
     * When a column is being dragged, @dnd-kit applies:
     * - opacity-50 class to the dragged column
     * - scale-[1.02] transform
     * - z-50 for elevation
     */
    test('should show visual feedback during column drag', async ({ page }) => {
      await openBoardWithResetColumns(page)

      // Create CDP session for manual drag control
      const client = await page.context().newCDPSession(page)

      try {
        // Get the first column's drag handle coordinates
        const columnElement = page.locator(
          `[data-testid="sortable-column-${STATUS_IDS.pending}"]`,
        )
        await columnElement.waitFor({ state: 'visible' })

        const box = await columnElement.boundingBox()
        if (!box) throw new Error('Column not visible')

        const sourceX = Math.round(box.x + box.width / 2)
        const sourceY = Math.round(box.y + 30)

        // Start drag (mousePressed)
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

        // Move slightly to trigger drag detection
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: sourceX + 50,
          y: sourceY,
          button: 'left',
          buttons: 1,
        })

        // opacity-50 is on the column only while it is the one being dragged.
        await expect(columnElement).toHaveCSS('opacity', '0.5')

        // Release the drag
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: sourceX + 50,
          y: sourceY,
          button: 'left',
          clickCount: 1,
          buttons: 0,
        })
      } finally {
        await client.detach()
      }
    })

    /**
     * Test dragging multiple columns in sequence.
     * Ensures state management handles consecutive drag operations.
     */
    test('should handle multiple sequential column drags', async ({ page }) => {
      await openBoardWithResetColumns(page)

      const initial = await getColumnTitles(page)
      const before = await getGridPositions(page)

      // First drag: Move Pending to Planning position
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.planning, {
        steps: 15,
        stepDelay: 25,
        dropDelay: 150,
      })

      const afterFirstDrag = await getColumnTitles(page)
      const afterFirst = await getGridPositions(page)

      // Second drag: Move MVP Release to Production Release position
      await swapColumns(
        page,
        STATUS_IDS.mvpRelease,
        STATUS_IDS.productionRelease,
        {
          steps: 15,
          stepDelay: 25,
          dropDelay: 150,
        },
      )

      const afterSecondDrag = await getColumnTitles(page)
      const afterSecond = await getGridPositions(page)

      // Verify both drags resulted in changes
      expect(afterFirstDrag.length).toBe(initial.length)
      expect(afterSecondDrag.length).toBe(initial.length)
      expect(afterFirst[STATUS_IDS.pending]).not.toEqual(
        before[STATUS_IDS.pending],
      )
      expect(afterSecond[STATUS_IDS.mvpRelease]).not.toEqual(
        afterFirst[STATUS_IDS.mvpRelease],
      )
    })
  })

  /**
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   * 10.3.4 同一Row内横移動
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Note: "ColumnInsertZone または Column Swap で実現"
   *
   * This section verifies that horizontal column movement within the same row
   * works correctly, using either:
   * - Column Swap (10.3.1)
   * - ColumnInsertZone (10.3.3)
   *
   * | 項目       | 値                          |
   * | ---------- | --------------------------- |
   * | 実装状態   | ✅ (via 10.3.1 + 10.3.3)    |
   * | E2Eカバー  | ✅ (covered by above tests) |
   */
  test.describe('10.3.4 同一Row内横移動', () => {
    /**
     * Verify horizontal column movement works via swap mechanism.
     * This is implicitly tested by 10.3.1 tests but we add explicit verification.
     */
    test('should support horizontal movement via column swap', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const initialPositions = await getGridPositions(page)

      // Verify all 5 columns exist
      expect(Object.keys(initialPositions).length).toBe(5)

      // Record initial positions for Planning and MVP Release
      const planningBefore = initialPositions[STATUS_IDS.planning]
      const mvpBefore = initialPositions[STATUS_IDS.mvpRelease]

      // Swap Planning with MVP Release (horizontal movement)
      await swapColumns(page, STATUS_IDS.planning, STATUS_IDS.mvpRelease, {
        steps: 20,
        stepDelay: 40,
        dropDelay: 250,
      })

      const newPositions = await getGridPositions(page)

      expect(Object.keys(newPositions).length).toBe(5)
      expect(newPositions[STATUS_IDS.planning]).toEqual(mvpBefore)
      expect(newPositions[STATUS_IDS.mvpRelease]).toEqual(planningBefore)
    })

    /**
     * Verify that columns maintain row position after horizontal drag.
     */
    test('should maintain row position after horizontal drag', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Record Pending's initial row
      const initialPositions = await getGridPositions(page)
      const pendingRowBefore = initialPositions[STATUS_IDS.pending]?.gridRow

      // Drag Pending toward Focus Development (horizontal movement)
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 200,
      })

      const positions = await getGridPositions(page)

      expect(Object.keys(positions).length).toBe(5)
      expect(positions[STATUS_IDS.pending]?.gridRow).toBe(pendingRowBefore)
      expect(positions[STATUS_IDS.pending]?.gridCol).not.toBe(
        initialPositions[STATUS_IDS.pending]?.gridCol,
      )
    })
  })
})
