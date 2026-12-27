/**
 * A board with one column shows its cards side by side, without the column.
 *
 * Issue #214 asked for a board without columns, as Maintenance Mode was. The
 * number of columns decides: the cards of an only column stand in a grid over
 * the whole board, and a second column turns it into a Kanban board again.
 * The order of the cards is that of the column, so a drag, an undo and a
 * reload are checked against the database.
 *
 * @see src/components/Board/CardGrid.tsx
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { cdpCardDragAndDrop } from '../helpers/cdp-drag'
import {
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
} from '../helpers/db-query'

/** Scratch board deleted before and after each test. */
const BOARD_NAME = 'Card grid scratch'

/** The repositories of the scratch board, in their order. */
const REPOSITORIES = ['one', 'two', 'three', 'four', 'five', 'six'] as const

test.describe('Board with one column', () => {
  test.use({
    storageState: 'e2e/.auth/user.json',
    // Three cards in a row beside the sidebar
    viewport: { width: 1440, height: 900 },
  })

  test.beforeEach(removeScratchBoard)
  test.afterEach(removeScratchBoard)

  test('shows its cards in rows over the whole board and no name or menu of the column', async ({
    page,
  }) => {
    // Arrange
    const { boardId } = await createScratchBoard()

    // Act
    await page.goto(`/board/${boardId}`)
    await expect(cardOf(page, 'six')).toBeVisible()

    // Assert: three in the first row, the fourth below the first
    const places = await readPlaces(page)
    expect(new Set([places.one.y, places.two.y, places.three.y]).size).toBe(1)
    expect(places.one.x).toBeLessThan(places.two.x)
    expect(places.two.x).toBeLessThan(places.three.x)
    expect(places.four.x).toBe(places.one.x)
    expect(places.four.y).toBeGreaterThan(places.one.y)
    await expect(
      page.getByRole('heading', { name: 'Parked', exact: true }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Column options' }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', {
        name: 'Add Repositories to this board',
        exact: true,
      }),
    ).toHaveCount(1)
  })

  test('shows one card below the other on a phone, inside the screen', async ({
    page,
  }) => {
    // Arrange
    const { boardId } = await createScratchBoard()
    await page.setViewportSize({ width: 375, height: 812 })

    // Act
    await page.goto(`/board/${boardId}`)
    await expect(cardOf(page, 'one')).toBeVisible()

    // Assert
    const places = await readPlaces(page)
    expect(places.two.x).toBe(places.one.x)
    expect(places.two.y).toBeGreaterThan(places.one.y)
    expect(places.one.x + places.one.width).toBeLessThanOrEqual(375)
    const isWiderThanTheScreen = await page
      .locator('[data-board-scroller]')
      .evaluate((board) => board.scrollWidth > board.clientWidth)
    expect(isWiderThanTheScreen).toBe(false)
  })

  test('a card dragged to another row stays there after a reload, and Z takes the drag back', async ({
    page,
  }) => {
    // Arrange
    const { boardId, cardIds } = await createScratchBoard()
    await page.goto(`/board/${boardId}`)
    await expect(cardOf(page, 'six')).toBeVisible()

    // Act: at rest, or the press misses the title and lands on a button
    await readPlaces(page)
    await cdpCardDragAndDrop(page, cardIds.one, cardIds.five)

    // Assert
    const orderAfterDrag = ['two', 'three', 'four', 'five', 'one', 'six']
    await expect.poll(() => readOrder(page)).toEqual(orderAfterDrag)
    await expect.poll(() => readStoredOrder(boardId)).toEqual(orderAfterDrag)
    await page.reload()
    await expect(cardOf(page, 'six')).toBeVisible()
    expect(await readOrder(page)).toEqual(orderAfterDrag)

    // Z works on the drags of this visit, so drag once more
    await readPlaces(page)
    await cdpCardDragAndDrop(page, cardIds.six, cardIds.two)
    await expect
      .poll(() => readOrder(page))
      .toEqual(['six', 'two', 'three', 'four', 'five', 'one'])
    await page.keyboard.press('z')
    await expect.poll(() => readOrder(page)).toEqual(orderAfterDrag)
    await expect.poll(() => readStoredOrder(boardId)).toEqual(orderAfterDrag)
  })

  test('a card dropped below a short card of another row takes its place', async ({
    page,
  }) => {
    // Arrange: a long comment makes the second row high, and leaves room
    // under "four"
    const { boardId } = await createScratchBoard({ five: 'long '.repeat(80) })
    await page.goto(`/board/${boardId}`)
    await expect(cardOf(page, 'six')).toBeVisible()
    const places = await readPlaces(page)
    const start = places.three
    const target = places.four
    expect(places.five.height).toBeGreaterThan(target.height + 60)

    // Act: held at its left edge, dropped 40px under "four"
    await page.mouse.move(start.x + 10, start.y + 10)
    await page.mouse.down()
    await page.mouse.move(start.x - 10, start.y + 30, { steps: 5 })
    await page.mouse.move(target.x + 100, target.y + target.height + 40, {
      steps: 15,
    })
    await page.mouse.up()

    // Assert
    await expect
      .poll(() => readOrder(page))
      .toEqual(['one', 'two', 'four', 'three', 'five', 'six'])
  })

  test('a card is moved with the keyboard alone', async ({ page }) => {
    // Arrange
    const { boardId, cardIds } = await createScratchBoard()
    await page.goto(`/board/${boardId}`)
    await expect(cardOf(page, 'six')).toBeVisible()
    const { one, two } = await readPlaces(page)

    // Act: an arrow key moves a lifted card by 25px
    await page.locator(`[data-repo-card-id="${cardIds.one}"]`).focus()
    await page.keyboard.press('Space')
    // dnd-kit listens for the keys of a drag in a timeout of its own
    await page.evaluate(
      async () => new Promise((resolve) => setTimeout(resolve)),
    )
    for (let moved = 0; moved < two.x - one.x; moved += 25) {
      await page.keyboard.press('ArrowRight')
    }
    await page.keyboard.press('Space')

    // Assert
    await expect
      .poll(() => readOrder(page))
      .toEqual(['two', 'one', 'three', 'four', 'five', 'six'])
  })

  test('Add Column brings the columns back, and deleting it shows the cards alone again', async ({
    page,
  }) => {
    // Arrange
    const { boardId } = await createScratchBoard()
    await page.goto(`/board/${boardId}`)
    await expect(page.getByTestId('card-grid')).toBeVisible()

    // Act
    await page.getByRole('button', { name: 'Add Column' }).click()
    await page.getByRole('dialog').getByLabel('Name').fill('Later')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Add Column' })
      .click()

    // Assert: the first column has its name and all cards
    const columns = page.locator('[data-testid^="status-column-"]')
    await expect(columns.getByRole('heading', { level: 2 })).toHaveText([
      'Parked',
      'Later',
    ])
    await expect(columns.first().locator('h3')).toHaveCount(6)

    // The confirmation says what the board looks like afterwards
    await columns.nth(1).getByRole('button', { name: 'Column options' }).click()
    await page.getByRole('menuitem', { name: 'Delete Column' }).click()
    await expect(page.getByRole('alertdialog')).toContainText(
      'One column is left then, and the board shows its cards without columns.',
    )
    await page.getByRole('button', { name: 'Delete column Later' }).click()
    await expect(page.getByTestId('card-grid').locator('h3')).toHaveCount(6)
  })

  test('the next column stands beside the only one, also when that was the fifth', async ({
    page,
  }) => {
    // Arrange: the first column goes, and the one at the far end stays
    const created = await createTestUserSupabaseClient().rpc(
      'create_board_with_status_lists',
      {
        p_name: BOARD_NAME,
        p_columns: [
          { name: 'Gone', color: '#111111' },
          { name: 'Stays', color: '#222222' },
        ],
      },
    )
    expect(created.error).toBeNull()
    const boardId: string = created.data.id
    const moved = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .update({ grid_col: 4 })
      .eq('board_id', boardId)
      .eq('name', 'Stays')
    expect(moved.error).toBeNull()
    await page.goto(`/board/${boardId}`)
    await page
      .locator('[data-testid^="status-column-"]')
      .filter({ hasText: 'Gone' })
      .getByRole('button', { name: 'Column options' })
      .click()
    await page.getByRole('menuitem', { name: 'Delete Column' }).click()
    await page.getByRole('button', { name: 'Delete column Gone' }).click()
    await expect(page.getByTestId('card-grid')).toBeVisible()

    // Act
    await page.getByRole('button', { name: 'Add Column' }).click()
    await page.getByRole('dialog').getByLabel('Name').fill('Next')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Add Column' })
      .click()

    // Assert: both on the first screen, here and in the database
    await expect(
      page.getByRole('heading', { name: 'Stays', exact: true }),
    ).toBeInViewport()
    await expect(
      page.getByRole('heading', { name: 'Next', exact: true }),
    ).toBeInViewport()
    const stored = await createServiceRoleSupabaseClient()
      .from('statuslist')
      .select('name, grid_row, grid_col')
      .eq('board_id', boardId)
      .order('grid_col')
    expect(stored.data).toEqual([
      { name: 'Stays', grid_row: 0, grid_col: 0 },
      { name: 'Next', grid_row: 0, grid_col: 1 },
    ])
  })

  test('a board made with the preset No Columns takes its first repository in the middle of the board, and the list of boards names no column', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards/new')
    await page.getByPlaceholder(/e\.g\., AI Experiments/i).fill(BOARD_NAME)
    await page.getByRole('radio', { name: /^No Columns/ }).click()

    // Act
    await page.getByRole('button', { name: 'Create Board' }).click()

    // Assert: an empty board says what to do
    await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/, { timeout: 15000 })
    await expect(
      page.getByText('No repositories yet. Press Add Repositories'),
    ).toBeVisible()
    await page
      .getByRole('button', {
        name: 'Add Repositories to this board',
        exact: true,
      })
      .click()
    await expect(page.getByPlaceholder('Search repositories...')).toBeFocused()

    // A card of its own, then the list of boards
    const boardId = page.url().split('/').pop() ?? ''
    await addCards(boardId)
    await page.goto('/boards')
    const boardCard = page
      .locator('[data-testid^="sortable-board-card-"]')
      .filter({ hasText: BOARD_NAME })
    await expect(boardCard).toContainText('6 repositories')
    await expect(
      boardCard.getByRole('list', { name: 'Repositories in each column' }),
    ).toHaveCount(0)
  })
})

type Repository = (typeof REPOSITORIES)[number]

/** A card by the name of its repository. */
function cardOf(page: Page, name: Repository) {
  return page
    .getByTestId('card-grid')
    .locator('[data-testid^="repo-card-"]')
    .filter({ has: page.getByRole('heading', { name: `/ ${name}` }) })
}

/** The repositories on screen, in the order of the page. */
async function readOrder(page: Page): Promise<string[]> {
  const titles = await page
    .getByTestId('card-grid')
    .locator('h3')
    .allInnerTexts()
  return titles.map((title) => title.split('/').pop()?.trim() ?? '')
}

/** The repositories of a board in the order the database holds. */
async function readStoredOrder(boardId: string): Promise<string[]> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('repocard')
    .select('repo_name')
    .eq('board_id', boardId)
    .order('order')
  if (error) throw new Error(`readStoredOrder failed: ${error.message}`)
  return data.map(({ repo_name }) => repo_name)
}

interface Place {
  x: number
  y: number
  width: number
  height: number
}

/** Where each card stands, once the cards have come to rest. */
async function readPlaces(page: Page): Promise<Record<Repository, Place>> {
  const cards = page
    .getByTestId('card-grid')
    .locator('[data-testid^="repo-card-"]')
  // A card slides in by 20px when the page has mounted. Two reads have to
  // lie frames apart, or both can see the same moment of it
  await expect
    .poll(async () =>
      cards.evaluateAll(async (elements) => {
        const readTops = (): string =>
          elements
            .map((element) => element.getBoundingClientRect().top)
            .join(' ')
        const before = readTops()
        await new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 50))
        })
        return readTops() === before
      }),
    )
    .toBe(true)
  const places = await cards.evaluateAll((elements) =>
    Object.fromEntries(
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect()
        const title = element.querySelector('h3')?.textContent ?? ''
        return [
          title.split('/').pop()?.trim() ?? '',
          {
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(width),
            height: Math.round(height),
          },
        ]
      }),
    ),
  )
  return places as Record<Repository, Place>
}

/**
 * A board with the one column "Parked" and six cards.
 *
 * @param comments - Comments of repositories, by name.
 */
async function createScratchBoard(
  comments: Partial<Record<Repository, string>> = {},
): Promise<{ boardId: string; cardIds: Record<Repository, string> }> {
  const created = await createTestUserSupabaseClient().rpc(
    'create_board_with_status_lists',
    { p_name: BOARD_NAME, p_columns: [{ name: 'Parked', color: '#111111' }] },
  )
  if (created.error || created.data === null) {
    throw new Error(
      `createScratchBoard failed: ${created.error?.message ?? 'no board'}`,
    )
  }
  const boardId: string = created.data.id
  const cardIds = await addCards(boardId)
  for (const [name, comment] of Object.entries(comments)) {
    const { error } = await createTestUserSupabaseClient()
      .from('projectinfo')
      .insert({ repo_owner: 'card-grid', repo_name: name, comment })
    if (error) throw new Error(`createScratchBoard comment: ${error.message}`)
  }
  return { boardId, cardIds }
}

/** Puts the six repositories into the only column of a board. */
async function addCards(boardId: string): Promise<Record<Repository, string>> {
  const testUser = createTestUserSupabaseClient()
  const column = await testUser
    .from('statuslist')
    .select('id')
    .eq('board_id', boardId)
    .single()
  if (column.error) throw new Error(`addCards failed: ${column.error.message}`)
  const inserted = await testUser
    .from('repocard')
    .insert(
      REPOSITORIES.map((name, order) => ({
        board_id: boardId,
        status_id: column.data.id,
        repo_owner: 'card-grid',
        repo_name: name,
        order,
        meta: {},
      })),
    )
    .select('id, repo_name')
  if (inserted.error) {
    throw new Error(`addCards failed: ${inserted.error.message}`)
  }
  return Object.fromEntries(
    inserted.data.map(({ id, repo_name }) => [repo_name, id]),
  ) as Record<Repository, string>
}

/** Deletes the scratch board with its cards, and the comments of its repositories. */
async function removeScratchBoard(): Promise<void> {
  const serviceRole = createServiceRoleSupabaseClient()
  const board = await serviceRole.from('board').delete().eq('name', BOARD_NAME)
  const memory = await serviceRole
    .from('projectinfo')
    .delete()
    .eq('repo_owner', 'card-grid')
  const error = board.error ?? memory.error
  if (error) throw new Error(`removeScratchBoard failed: ${error.message}`)
}
