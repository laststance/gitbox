/**
 * A Repository on Several Boards E2E Tests (Issue #461)
 *
 * The user turns "Repositories on Several Boards" on in the settings, puts
 * repositories of one board on another, and turns it off again. What the
 * database refuses is in `several-boards-data-access.spec.ts`, how it is with
 * the switch off in `one-repo-across-boards.spec.ts`.
 *
 * Fixtures: `testuser/test-repo` (To Do) and `testuser/another-repo` (Focus
 * Development) are on Test Board in `seed.sql`; Work Projects has no card.
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  PROJECT_INFO_IDS,
  WORK_PROJECTS_STATUS_IDS,
  createServiceRoleSupabaseClient,
  querySingle,
  TEST_USER_ID,
  resetBoardNames,
  resetProjectInfoComments,
  resetRepoCards,
  resetUserSettings,
} from '../helpers/db-query'

/** Id of a third board that one test makes. No other spec uses it. */
const THIRD_BOARD_ID = '00000000-0000-4000-8000-000000000461'

const THE_SWITCH = 'Repositories on Several Boards'

/** The two repositories of Test Board that these tests put on Work Projects. */
const REPOSITORIES = ['testuser/test-repo', 'testuser/another-repo'] as const

interface PlacedCard {
  id: string
  board_id: string
  status_id: string
  order: number
  repo_name: string
}

/** Where the cards of both repositories are, by the database. */
async function readCards(): Promise<PlacedCard[]> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('repocard')
    .select('id, board_id, status_id, order, repo_name')
    .in('board_id', [BOARD_IDS.testBoard, BOARD_IDS.workProjects])
    .eq('repo_owner', 'testuser')
    .in('repo_name', ['test-repo', 'another-repo'])
    .order('repo_name')
  if (error) throw new Error(`readCards: ${error.message}`)
  return data
}

/** Turns the switch in the settings and waits until the server has stored it. */
async function turn(page: Page, isOn: boolean): Promise<void> {
  await page.goto('/settings')
  const theSwitch = page.getByRole('switch', { name: THE_SWITCH })
  await expect(theSwitch).toBeChecked({ checked: !isOn })
  await theSwitch.click()
  await expect(theSwitch).toBeChecked({ checked: isOn })
  // A load shows what is stored, not what was pressed
  await expect(async () => {
    await page.reload()
    await expect(theSwitch).toBeChecked({ checked: isOn, timeout: 2000 })
  }).toPass()
}

/** Opens a board and its picker, and waits for the repositories. */
async function openPicker(page: Page, boardId: string): Promise<Locator> {
  await page.goto(`/board/${boardId}`)
  await page
    .getByRole('button', { name: /^add repositories$/i })
    .first()
    .click()
  await expect(page.getByPlaceholder(/search repositories/i)).toBeVisible()
  const options = page.getByRole('listbox', { name: 'Repository options' })
  await expect(options).toBeVisible()
  return options
}

/** Puts cards of both repositories on Work Projects, past the app. */
async function placeBothOnWorkProjects(): Promise<void> {
  const supabase = createServiceRoleSupabaseClient()
  const { error } = await supabase.from('repocard').insert(
    REPOSITORIES.map((fullName, index) => ({
      board_id: BOARD_IDS.workProjects,
      status_id: WORK_PROJECTS_STATUS_IDS.backlog,
      repo_owner: 'testuser',
      repo_name: fullName.split('/')[1],
      order: index,
      meta: {},
    })),
  )
  if (error) throw new Error(`placeBothOnWorkProjects: ${error.message}`)
}

/** Allows several boards, past the app. */
async function allowSeveralBoards(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .update({ allow_repository_on_several_boards: true })
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`allowSeveralBoards: ${error.message}`)
}

/** Makes a third board with one column and no card. */
async function makeThirdBoard(): Promise<void> {
  const supabase = createServiceRoleSupabaseClient()
  const board = await supabase.from('board').insert({
    id: THIRD_BOARD_ID,
    user_id: TEST_USER_ID,
    name: 'Third board',
    position: 9,
  })
  const column = await supabase
    .from('statuslist')
    .insert({ board_id: THIRD_BOARD_ID, name: 'Repositories', order: 0 })
  const error = board.error ?? column.error
  if (error) throw new Error(`makeThirdBoard: ${error.message}`)
}

test.describe('A repository on several boards', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  const reset = async (): Promise<void> => {
    await createServiceRoleSupabaseClient()
      .from('board')
      .delete()
      .eq('id', THIRD_BOARD_ID)
    await resetBoardNames()
    await resetRepoCards()
    await resetProjectInfoComments()
    await resetUserSettings()
  }
  test.beforeEach(reset)
  test.afterAll(reset)

  // Value: protects=the user turns the setting on and puts repositories of one board on another in one go, and the first board stays as it was; fails_when=the picker still holds them back, the add is refused, or a card of the first board moves; why_new=the rule of #215 is a choice now; seam=GitHub is a mock and the fixture user stands in for the real account; no_claim=a private repository
  test('two repositories of another board are added with one press', async ({
    page,
  }) => {
    // Arrange
    const before = await readCards()
    await turn(page, true)

    // Act
    const options = await openPicker(page, BOARD_IDS.workProjects)
    for (const fullName of REPOSITORIES) {
      const option = options.getByRole('option').filter({ hasText: fullName })
      await expect(option.getByText('On Test Board')).toBeVisible()
      await option.click()
    }
    await expect(
      page.getByRole('list', { name: 'Already placed elsewhere' }),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Add (2)' }).click()

    // Assert: both on this board, and none changed on the other
    const cards = page.locator('main [data-testid^="repo-card-"]')
    await expect(cards.filter({ hasText: 'test-repo' })).toBeVisible()
    await expect(cards.filter({ hasText: 'another-repo' })).toBeVisible()
    // What was saved for it came along
    await expect(
      cards.filter({ hasText: 'test-repo' }).getByTestId('comment-text'),
    ).not.toBeEmpty()
    const after = await readCards()
    expect(after).toHaveLength(4)
    expect(
      after.filter(({ board_id }) => board_id === BOARD_IDS.testBoard),
    ).toEqual(before)
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await expect(
      page
        .getByTestId(`repo-card-${CARD_IDS.card1}`)
        .getByTestId('comment-text'),
    ).not.toBeEmpty()
  })

  // Value: protects=what is saved for a repository is one and the same on both boards, and a card that is removed takes only its own place along; fails_when=a comment stays on the board it was typed on, or a removal deletes the other card or the memory; why_new=two cards of a repository were not possible; seam=the second card is placed past the app; no_claim=note, links and v1 plan, which are columns of the same row
  test('a comment typed on one board is on the other, also when its card is removed', async ({
    page,
  }) => {
    // Arrange
    await allowSeveralBoards()
    await placeBothOnWorkProjects()
    await page.goto(`/board/${BOARD_IDS.workProjects}`)
    const card = page
      .locator('main [data-testid^="repo-card-"]')
      .filter({ hasText: 'test-repo' })
    await expect(card).toBeVisible()

    // Act: type on Work Projects
    await card.getByTestId('comment-display').click()
    await card.locator('textarea').fill('Written on Work Projects')
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Comment saved', { exact: true })).toBeVisible()

    // Assert: read on Test Board
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const otherCard = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    await expect(otherCard.getByTestId('comment-text')).toHaveText(
      'Written on Work Projects',
    )

    // Act: remove the one on Work Projects
    await page.goto(`/board/${BOARD_IDS.workProjects}`)
    await card.locator('[data-testid^="overflow-menu-trigger-"]').click()
    await page.getByRole('menuitem', { name: 'Remove from Board' }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /remove/i })
      .click()
    await expect(card).toHaveCount(0)

    // Assert
    await expect
      .poll(async () =>
        (await readCards())
          .filter(({ repo_name }) => repo_name === 'test-repo')
          .map(({ id }) => id),
      )
      .toEqual([CARD_IDS.card1])
    expect(
      await querySingle('projectinfo', { id: PROJECT_INFO_IDS.projinfo1 }),
    ).toMatchObject({ comment: 'Written on Work Projects' })
  })

  // Value: protects=turning it off loses no card, and only a new second card is refused; fails_when=cards vanish, cannot be moved any more, or a third board is offered the repository; why_new=as above; seam=the second cards are placed past the app; no_claim=the drag of such a card, which no rule of this setting reads
  test('the cards stay when it is turned off, and a third board does not get one', async ({
    page,
  }) => {
    // Arrange
    await allowSeveralBoards()
    await placeBothOnWorkProjects()
    await makeThirdBoard()

    // Act
    await turn(page, false)

    // Assert: on both boards
    await page.goto(`/board/${BOARD_IDS.workProjects}`)
    const cards = page.locator('main [data-testid^="repo-card-"]')
    await expect(cards).toHaveCount(2)

    // Assert: a third board names the first one of each on /boards
    await page.goto(`/board/${THIRD_BOARD_ID}`)
    await page
      .getByRole('button', { name: /^add repositories$/i })
      .first()
      .click()
    const held = page.getByRole('list', { name: 'Already placed elsewhere' })
    for (const fullName of REPOSITORIES) {
      const row = held.getByRole('listitem').filter({ hasText: fullName })
      await expect(row).toHaveCount(1)
      await expect(row).toContainText('On Work Projects')
    }
  })

  // Value: protects=the list of boards in the details reads as one sentence on a phone; fails_when=the comma after a board name of several lines starts a line of its own; why_new=seen on 2026-12-31 with a name of 50 letters; seam=the cards and the name are written past the app; no_claim=a name of one line, where the comma always followed
  test('the comma follows a board name that takes several lines in the details', async ({
    page,
  }) => {
    // Arrange: the board that is named first
    await allowSeveralBoards()
    await placeBothOnWorkProjects()
    const { error } = await createServiceRoleSupabaseClient()
      .from('board')
      .update({ name: 'W'.repeat(50) })
      .eq('id', BOARD_IDS.workProjects)
    expect(error).toBeNull()
    await page.setViewportSize({ width: 375, height: 740 })

    // Act
    await page.goto('/cockpit?repo=testuser%2Ftest-repo')
    const name = page.getByRole('dialog').getByRole('link', { name: /^W+$/ })
    await expect(name).toBeVisible()

    // Assert
    const lines = await name.evaluate((link) => {
      const comma = document.createRange()
      comma.setStart(link.nextSibling as Text, 0)
      comma.setEnd(link.nextSibling as Text, 1)
      const nameLines = [...link.getClientRects()]
      return {
        isNameOnSeveralLines: nameLines.length > 1,
        // From the end of the name to the comma, on both axes
        commaGapPx: Math.round(
          comma.getBoundingClientRect().left - (nameLines.at(-1)?.right ?? 0),
        ),
        isCommaOnLastLine:
          Math.abs(
            comma.getBoundingClientRect().bottom -
              (nameLines.at(-1)?.bottom ?? 0),
          ) < 5,
      }
    })
    expect(lines).toEqual({
      isNameOnSeveralLines: true,
      commaGapPx: 0,
      isCommaOnLastLine: true,
    })
  })
})
