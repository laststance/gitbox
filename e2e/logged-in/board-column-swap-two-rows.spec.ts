/**
 * Column Drag & Drop E2E Tests: swaps between rows
 *
 * PRD Section 10.3 - Column Drag & Drop
 *
 * Structure:
 * - 10.3.5 縦方向Column Swap（Row間位置入れ替え）
 * - 10.3.6 斜め方向Column Swap（対角線位置入れ替え）
 *
 * Not in kanban-dnd/, on purpose: column-drop-zones.spec.ts says why.
 *
 * @see Spec/PRD.md Section 10.3
 * @see e2e/helpers/board-at-rest.ts for the board at rest before and after a drag
 * @see e2e/helpers/cdp-drag.ts for CDP drag helper implementation
 */

import { expect, test } from '../fixtures/coverage'
import {
  getColumnTitles,
  getGridPositions,
  moveColumnToNewRow,
  openBoardWithResetColumns,
  swapColumns,
} from '../helpers/board-at-rest'
import { resetStatusListPositions, STATUS_IDS } from '../helpers/db-query'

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
   * 10.3.5 縦方向Column Swap（Row間位置入れ替え）
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Diagram:
   * Row 0: [ A ] [   ] [   ]         Row 0: [ B ] [   ] [   ]
   * Row 1: [ B ] [   ] [   ]   →     Row 1: [ A ] [   ] [   ]
   *          ↓___↑                           (A と B が Row を入れ替え)
   *
   * | 項目          | 値                                |
   * | ------------- | --------------------------------- |
   * | 実装状態      | ✅ 実装済み                       |
   * | E2Eカバー     | ⬜ 未カバー → ✅ このセクションで対応 |
   * | Server Action | `swapStatusListPositions()`       |
   * | CDP Helper    | `cdpColumnDragAndDrop()`          |
   *
   * **前提条件**: NewRowDropZone でカラムを Row 1 に移動してマルチRow構成を作成
   */
  test.describe('10.3.5 縦方向Column Swap（Row間位置入れ替え）', () => {
    /**
     * Create multi-row layout and verify vertical swap between rows.
     * Step 1: Move status-3 to Row 1 via NewRowDropZone
     * Step 2: Swap status-1 (Row 0) with status-3 (Row 1)
     * Expected: status-1 moves to Row 1, status-3 moves to Row 0
     *
     * @slow Uses multiple CDP drag operations
     */
    test('should swap columns vertically between different rows @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Step 1: Create multi-row layout by moving Focus Development to a new row
      const initialPositions = await getGridPositions(page)

      // Verify all 5 columns exist
      expect(Object.keys(initialPositions).length).toBe(5)

      // Move Focus Development to a new row (CSS row 2)
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)

      // Step 2: Perform vertical swap - drag Pending (Row 1) to Focus Development (Row 2)
      const status1BeforeSwap = positionsAfterNewRow[STATUS_IDS.pending]
      const status3BeforeSwap =
        positionsAfterNewRow[STATUS_IDS.focusDevelopment]

      // Perform vertical swap
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 40,
        dropDelay: 300,
      })

      const positionsAfterSwap = await getGridPositions(page)

      // Verify swap occurred - positions should be exchanged
      const status1AfterSwap = positionsAfterSwap[STATUS_IDS.pending]
      const status3AfterSwap = positionsAfterSwap[STATUS_IDS.focusDevelopment]

      expect(Object.keys(positionsAfterSwap).length).toBe(5)
      expect(status1AfterSwap).toEqual(status3BeforeSwap)
      expect(status3AfterSwap).toEqual(status1BeforeSwap)
    })

    /**
     * Verify grid integrity after vertical swap operation.
     * All columns should remain with valid grid positions.
     */
    test('should maintain grid integrity after vertical swap @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Create multi-row layout
      await moveColumnToNewRow(page, STATUS_IDS.planning, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.planning]?.gridRow).toBe(2)
      const pendingBefore = positionsAfterNewRow[STATUS_IDS.pending]
      const planningBefore = positionsAfterNewRow[STATUS_IDS.planning]

      // Attempt vertical swap
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.planning, {
        steps: 25,
        stepDelay: 40,
        dropDelay: 300,
      })

      const finalPositions = await getGridPositions(page)

      expect(Object.keys(finalPositions).length).toBe(5)
      expect(finalPositions[STATUS_IDS.pending]).toEqual(planningBefore)
      expect(finalPositions[STATUS_IDS.planning]).toEqual(pendingBefore)
    })
  })

  /**
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   * 10.3.6 斜め方向Column Swap（対角線位置入れ替え）
   * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   *
   * PRD Diagram:
   * Row 0: [ A ] [   ] [   ]         Row 0: [   ] [   ] [ B ]
   * Row 1: [   ] [   ] [ B ]   →     Row 1: [ A ] [   ] [   ]
   *          ↘_________↗                     (A と B が斜めに入れ替え)
   *
   * | 項目          | 値                                      |
   * | ------------- | --------------------------------------- |
   * | 実装状態      | ✅ 実装済み                             |
   * | E2Eカバー     | ⬜ 未カバー → ✅ このセクションで対応     |
   * | Server Action | `swapStatusListPositions()`             |
   * | CDP Helper    | `cdpColumnDragAndDrop()`                |
   *
   * **前提条件**: NewRowDropZone でカラムを Row 1 に移動してマルチRow構成を作成
   * **挙動**: gridRow と gridCol の両方を完全交換
   */
  test.describe('10.3.6 斜め方向Column Swap（対角線位置入れ替え）', () => {
    /**
     * Create multi-row layout and verify diagonal swap.
     * Step 1: Move status-4 to Row 1 via NewRowDropZone
     * Step 2: Swap status-1 (Row 0, Col 1) with status-4 (Row 1, different Col)
     * Expected: Both gridRow and gridCol are exchanged
     *
     * @slow Uses multiple CDP drag operations
     */
    test('should swap columns diagonally across rows and columns @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Move MVP Release to Row 1 (CSS row 2)
      await moveColumnToNewRow(page, STATUS_IDS.mvpRelease, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.mvpRelease]?.gridRow).toBe(2)

      // Step 2: Perform diagonal swap
      // Pending is at (Row 1, Col 1)
      // MVP Release is now at (Row 2, Col X) - different row AND potentially different col
      const status1Before = positionsAfterNewRow[STATUS_IDS.pending]
      const status4Before = positionsAfterNewRow[STATUS_IDS.mvpRelease]

      // Verify they are at different rows (and potentially different columns)
      expect(status1Before?.gridRow).not.toBe(status4Before?.gridRow)

      // Perform diagonal swap
      await swapColumns(page, STATUS_IDS.pending, STATUS_IDS.mvpRelease, {
        steps: 30,
        stepDelay: 40,
        dropDelay: 350,
      })

      const positionsAfterSwap = await getGridPositions(page)

      const status1After = positionsAfterSwap[STATUS_IDS.pending]
      const status4After = positionsAfterSwap[STATUS_IDS.mvpRelease]

      expect(Object.keys(positionsAfterSwap).length).toBe(5)
      expect(status1After).toEqual(status4Before)
      expect(status4After).toEqual(status1Before)
    })

    /**
     * Verify that diagonal swap preserves all column data.
     * Column titles and count should remain unchanged after swap.
     */
    test('should preserve column data after diagonal swap @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      const originalTitles = await getColumnTitles(page)

      // Create multi-row layout
      await moveColumnToNewRow(page, STATUS_IDS.productionRelease, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.productionRelease]?.gridRow).toBe(
        2,
      )

      // Attempt diagonal swap
      await swapColumns(
        page,
        STATUS_IDS.planning,
        STATUS_IDS.productionRelease,
        {
          steps: 30,
          stepDelay: 40,
          dropDelay: 350,
        },
      )

      const titlesAfterSwap = await getColumnTitles(page)
      const positionsAfterSwap = await getGridPositions(page)

      // Titles stay. Their places do not: a refused drag keeps both.
      expect(titlesAfterSwap.sort()).toEqual(originalTitles.sort())
      expect(titlesAfterSwap.length).toBe(5)
      expect(positionsAfterSwap[STATUS_IDS.planning]).toEqual(
        positionsAfterNewRow[STATUS_IDS.productionRelease],
      )
      expect(positionsAfterSwap[STATUS_IDS.productionRelease]).toEqual(
        positionsAfterNewRow[STATUS_IDS.planning],
      )
    })

    /**
     * Verify grid positions are valid after diagonal swap.
     * All positions should be >= 1 (CSS 1-indexed).
     */
    test('should maintain valid grid positions after diagonal swap @slow', async ({
      page,
    }) => {
      await openBoardWithResetColumns(page)

      // Create multi-row layout with Focus Development
      await moveColumnToNewRow(page, STATUS_IDS.focusDevelopment, {
        steps: 25,
        stepDelay: 35,
        dropDelay: 300,
      })

      const positionsAfterNewRow = await getGridPositions(page)
      expect(positionsAfterNewRow[STATUS_IDS.focusDevelopment]?.gridRow).toBe(2)

      // Attempt diagonal swap between Planning and Focus Development
      await swapColumns(
        page,
        STATUS_IDS.planning,
        STATUS_IDS.focusDevelopment,
        {
          steps: 30,
          stepDelay: 40,
          dropDelay: 350,
        },
      )

      const finalPositions = await getGridPositions(page)

      expect(Object.keys(finalPositions).length).toBe(5)
      expect(finalPositions[STATUS_IDS.planning]).toEqual(
        positionsAfterNewRow[STATUS_IDS.focusDevelopment],
      )
      expect(finalPositions[STATUS_IDS.focusDevelopment]).toEqual(
        positionsAfterNewRow[STATUS_IDS.planning],
      )
    })
  })
})
