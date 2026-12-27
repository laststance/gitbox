/**
 * Board Settings In Two Tabs E2E Tests
 *
 * `board.settings` is one JSON column. A save used to write the whole of it
 * back from the copy its tab had, so a tab that was opened earlier undid what
 * another tab had changed since (issue #371). A save now sends the settings
 * the user changed, and the database merges them.
 *
 * What the database function does on its own is in
 * board-settings-data-access.spec.ts.
 */

import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
  querySupabase,
  resetBoardSettings,
} from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

const BOARD_URL = `/board/${BOARD_IDS.testBoard}`

/** A board one test deletes behind the back of its page. */
const DELETED_BOARD_ID = '00000000-0000-0000-0000-000000371002'

/** Open the test board and wait until its first card is there. */
async function openTestBoard(page: Page): Promise<void> {
  await page.goto(BOARD_URL, { waitUntil: 'networkidle' })
  await expect(page.getByTestId(`repo-card-${CARD_IDS.card1}`)).toBeVisible()
}

/** Open Board Settings on its Cards tab. */
async function openCardsTab(page: Page): Promise<void> {
  await openBoardSettings(page)
  await page.getByRole('dialog').getByRole('tab', { name: 'Cards' }).click()
}

/** Press Save Settings and wait until the dialog has closed. */
async function saveCardsTab(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save Settings' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** The settings of the test board as the database holds them. */
async function readStoredSettings(): Promise<unknown> {
  const [board] = await querySupabase<{ settings: unknown }>('board', {
    id: BOARD_IDS.testBoard,
  })
  return board?.settings
}

test.describe('Board settings in two tabs (Authenticated)', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(resetBoardSettings)
  test.afterEach(resetBoardSettings)

  // Value: protects=a display setting stays as the user left it when a tab that was opened earlier saves another one; fails_when=Save Settings sends all it shows, or the action writes the whole column; why_new=every other test has one tab; seam=none; no_claim=the older tab before it saves, which shows its own copy
  test('a tab that was opened earlier keeps the description off when it saves the font weight', async ({
    page: olderTab,
  }) => {
    // Arrange: both tabs read the settings before either of them saves
    const newerTab = await olderTab.context().newPage()
    await openTestBoard(olderTab)
    await openTestBoard(newerTab)
    await openCardsTab(newerTab)
    await newerTab.getByTestId('toggle-github-description').click()
    await saveCardsTab(newerTab)
    const descriptionInOlderTab = olderTab
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByText('A test repository for GitBox')
    await expect(descriptionInOlderTab).toBeVisible()

    // Act
    await openCardsTab(olderTab)
    await olderTab.getByTestId('font-weight-semibold').click()
    await saveCardsTab(olderTab)

    // Assert: both choices are stored, and the older tab shows both
    expect(await readStoredSettings()).toEqual({
      cardDisplay: {
        showGitHubDescription: false,
        commentText: { fontWeight: 'semibold' },
      },
    })
    await expect(descriptionInOlderTab).toHaveCount(0)
  })

  // Value: protects=the subtitle switch and the Cards tab do not undo each other; fails_when=one of the two actions writes the whole column from a copy; why_new=their tests each run one of them; seam=none; no_claim=none
  test('the subtitle switch of one tab and the Cards tab of another are both stored', async ({
    page: subtitleTab,
  }) => {
    // Arrange
    const cardsTab = await subtitleTab.context().newPage()
    await openTestBoard(subtitleTab)
    await openTestBoard(cardsTab)
    await openBoardSettings(subtitleTab)
    await openCardsTab(cardsTab)
    await cardsTab.getByTestId('font-size-lg').click()

    // Act: both are sent before either has been answered
    await Promise.all([
      subtitleTab.getByTestId('toggle-show-subtitle').click(),
      cardsTab.getByRole('button', { name: 'Save Settings' }).click(),
    ])

    // Assert
    await expect(subtitleTab.getByText('Subtitle is now hidden')).toBeVisible()
    await expect(cardsTab.getByRole('dialog')).toHaveCount(0)
    expect(await readStoredSettings()).toEqual({
      showSubtitle: false,
      cardDisplay: { commentText: { fontSize: 'lg' } },
    })
  })

  // Value: protects=a setting turned off and on again in one visit ends on; fails_when=the dialog compares with the settings the page was loaded with and finds no change; why_new=no test saved twice against the database; seam=none; no_claim=none
  test('a setting turned off, saved, turned on and saved is on', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const description = page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByText('A test repository for GitBox')
    await openCardsTab(page)
    await page.getByTestId('toggle-github-description').click()
    await saveCardsTab(page)
    await expect(description).toHaveCount(0)

    // Act
    await openCardsTab(page)
    await page.getByTestId('toggle-github-description').click()
    await saveCardsTab(page)

    // Assert: at once and in the database
    await expect(description).toBeVisible()
    expect(await readStoredSettings()).toEqual({
      cardDisplay: { showGitHubDescription: true },
    })
  })

  // Value: protects=Save Settings without a change closes the dialog and writes nothing; fails_when=an empty or a full save is sent; why_new=the unit test replaces the action; seam=none; no_claim=none
  test('saving without a change closes the dialog and sends nothing', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await openCardsTab(page)
    const actionRequests: string[] = []
    page.on('request', (request) => {
      if (request.headers()['next-action']) actionRequests.push(request.url())
    })

    // Act
    await saveCardsTab(page)

    // Assert
    expect(actionRequests).toEqual([])
    expect(await readStoredSettings()).toEqual({})
  })

  // Value: protects=a save that changed no board says so and keeps the choices on screen; fails_when=the function answers a missing board with success; why_new=no test had a save the database refused; seam=the board is deleted with the service role; no_claim=none
  test('a save for a board that was deleted elsewhere says it failed and keeps the dialog open', async ({
    page,
  }) => {
    // Arrange
    const serviceRole = createServiceRoleSupabaseClient()
    await serviceRole.from('board').delete().eq('id', DELETED_BOARD_ID)
    const created = await serviceRole.from('board').insert({
      id: DELETED_BOARD_ID,
      user_id: TEST_USER_ID,
      name: 'Two tabs: deleted board',
    })
    expect(created.error).toBeNull()
    await page.goto(`/board/${DELETED_BOARD_ID}`, { waitUntil: 'networkidle' })
    await openCardsTab(page)
    await page.getByTestId('font-size-lg').click()
    const deleted = await serviceRole
      .from('board')
      .delete()
      .eq('id', DELETED_BOARD_ID)
    expect(deleted.error).toBeNull()

    // Act
    await page.getByRole('button', { name: 'Save Settings' }).click()

    // Assert
    await expect(page.getByText('Failed to update settings')).toBeVisible()
    await expect(page.getByTestId('font-size-lg')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
