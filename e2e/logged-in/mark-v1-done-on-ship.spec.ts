/**
 * "Mark v1 Done" on Focus Board E2E Tests
 *
 * A repository that is moved to `Shipped` can have a v1 plan that is still
 * open. The toast of the move offers to mark it done. These tests ship with
 * the button, a drag, the keyboard and a finger, look at the plan in the
 * database and on the card of the board, and change the plan behind the page.
 *
 * What a refused, a late and a broken off answer do is in the component test.
 *
 * @see src/tests/unit/components/Portfolio/FocusBoard.test.tsx
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { cdpDragAndDrop } from '../helpers/cdp-drag'
import {
  BOARD_IDS,
  CARD_IDS,
  createServiceRoleSupabaseClient,
  querySupabase,
  resetRepoCards,
  STATUS_IDS,
  TEST_USER_ID,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'
import { readV1Plan, saveV1Plan, type StoredV1Plan } from '../helpers/v1-plan'

/** GitHub ids of mock repositories. */
const TEST_REPO_ID = 1
const ANOTHER_REPO_ID = 2
const VITE_ID = 4
const NSX_ID = 5
const LONG_NAME_ID = 2001

/** Approved, and one of two steps is left. */
const APPROVED_PLAN = {
  v1_definition: 'Runs a script in every package.',
  v1_steps: [
    { text: 'README.md shows the install command', done: true },
    { text: 'pnpm test passes', done: false },
  ],
  v1_approved_at: '2026-12-26T12:00:00+00:00',
} satisfies Partial<StoredV1Plan>

const READY_PLAN = {
  ...APPROVED_PLAN,
  v1_steps: [
    { text: 'README.md shows the install command', done: true },
    { text: 'pnpm test passes', done: true },
  ],
} satisfies Partial<StoredV1Plan>

async function giveStages(stageById: Record<number, string>): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .insert(
      Object.entries(stageById).map(([id, stage]) => ({
        user_id: TEST_USER_ID,
        github_repo_id: Number(id),
        stage,
      })),
    )
  if (error) throw new Error(`giveStages failed: ${error.message}`)
}

async function readStage(repositoryId: number): Promise<string | undefined> {
  const [row] = await querySupabase<{ stage: string }>('repository_portfolio', {
    user_id: TEST_USER_ID,
    github_repo_id: repositoryId,
  })
  return row?.stage
}

/** The seed as it was: its five cards, no stage and no plan. */
async function resetSeed(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`resetSeed failed: ${error.message}`)
  await resetRepoCards()
}

const pressOnCard = async (
  page: Page,
  label: string,
  repository: string,
): Promise<void> =>
  page
    .getByRole('button', { name: `${label} ${repository}`, exact: true })
    .click()

/** The toast that holds a text. */
const toastWith = (page: Page, text: string): Locator =>
  page.locator('[data-sonner-toast]').filter({ hasText: text })

const cardsInShipped = (page: Page): Locator =>
  page
    .getByRole('region', { name: 'Shipped', exact: true })
    .getByRole('heading', { level: 3 })

/** Opens the details of a repository and waits for the line of its v1 plan. */
async function expectPlanInDetails(
  page: Page,
  repository: string,
  title: string,
): Promise<void> {
  await pressOnCard(page, 'Details of', repository)
  const panel = page.getByRole('dialog', { name: repository })
  await expect(panel.getByRole('heading', { name: title })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
}

test.describe('Mark v1 Done on Focus Board', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetSeed)
  test.afterAll(resetSeed)

  test('Ship offers it for a plan that is ready, and a press marks the plan done, also on the card of the board', async ({
    page,
  }) => {
    // Arrange
    await saveV1Plan('laststance/nsx', READY_PLAN)
    await giveStages({ [NSX_ID]: 'Polish' })
    await page.goto('/focus')

    // Act
    await pressOnCard(page, 'Ship', 'laststance/nsx')

    // Assert: shipping alone leaves the plan as it is
    const toast = toastWith(page, 'laststance/nsx moved to Done')
    await expect(toast.getByRole('button')).toHaveText(['Undo', 'Mark v1 Done'])
    expect((await readV1Plan('laststance/nsx')).v1_done_at).toBeNull()

    // Act
    await toast.getByRole('button', { name: 'Mark v1 Done' }).click()

    // Assert
    await expect(toastWith(page, 'laststance/nsx marked v1 done')).toBeVisible()
    await expect(toast).toHaveCount(0)
    expect(await readV1Plan('laststance/nsx')).toEqual({
      v1_definition: 'Runs a script in every package.',
      v1_steps: [
        { text: 'README.md shows the install command', done: true },
        { text: 'pnpm test passes', done: true },
      ],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: '2026-12-26T12:00:00+00:00',
      v1_done_at: expect.any(String),
    })
    expect(await readStage(NSX_ID)).toBe('Done')
    await expectPlanInDetails(page, 'laststance/nsx', 'v1 · Done')

    // Act: Reopen leaves the plan alone, and the next Ship offers nothing
    await pressOnCard(page, 'Reopen', 'laststance/nsx')
    await pressOnCard(page, 'Polish', 'laststance/nsx')
    await pressOnCard(page, 'Ship', 'laststance/nsx')

    // Assert
    await expect(toast.getByRole('button')).toHaveText(['Undo'])
    expect((await readV1Plan('laststance/nsx')).v1_done_at).not.toBeNull()

    // Assert: and the board shows it
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await expect(
      page.getByTestId(`repo-card-${CARD_IDS.card4}`).getByTestId('v1-block'),
    ).toHaveText(/^v1 done · /)
  })

  test('a drag to Shipped offers it for a plan with a step left, and the keyboard marks every step done', async ({
    page,
  }) => {
    // Arrange: four columns beside each other
    await page.setViewportSize({ width: 1440, height: 900 })
    await saveV1Plan('laststance/nsx', APPROVED_PLAN)
    await giveStages({ [NSX_ID]: 'Active' })
    await page.goto('/focus')

    // Act: Sonner's key leads into the toasts
    await cdpDragAndDrop(
      page,
      'button[aria-label="Move laststance/nsx"]',
      'section:has(h2:text-is("Shipped"))',
      { stepDelay: 20 },
    )
    const markDone = page.getByRole('button', { name: 'Mark v1 Done' })
    await expect(markDone).toBeVisible()
    await page.keyboard.press('Alt+t')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(markDone).toBeFocused()
    // Two buttons: the frame tells which one Enter presses
    await expect(markDone).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')

    // Assert
    await expect(toastWith(page, 'laststance/nsx marked v1 done')).toBeVisible()
    await expect(cardsInShipped(page)).toHaveText(['laststance/nsx'])
    expect(await readV1Plan('laststance/nsx')).toMatchObject({
      v1_steps: [
        { text: 'README.md shows the install command', done: true },
        { text: 'pnpm test passes', done: true },
      ],
      v1_done_at: expect.any(String),
    })
    expect(await readStage(NSX_ID)).toBe('Done')
  })

  test('Ship offers nothing without a plan, with a draft and with a plan that is done', async ({
    page,
  }) => {
    // Arrange: testuser/test-repo has no plan. The first one gets the offer,
    // and its button must not stay on the toasts that follow
    await saveV1Plan('laststance/create-react-app-vite', READY_PLAN)
    await saveV1Plan('testuser/another-repo', {
      ...APPROVED_PLAN,
      v1_approved_at: null,
    })
    await saveV1Plan('laststance/nsx', {
      ...READY_PLAN,
      v1_done_at: '2026-12-27T12:00:00+00:00',
    })
    await giveStages({
      [TEST_REPO_ID]: 'Polish',
      [ANOTHER_REPO_ID]: 'Polish',
      [VITE_ID]: 'Polish',
      [NSX_ID]: 'Polish',
    })
    await page.goto('/focus')
    await pressOnCard(page, 'Ship', 'laststance/create-react-app-vite')
    await expect(
      page.getByRole('button', { name: 'Mark v1 Done' }),
    ).toBeVisible()

    for (const repository of [
      'testuser/test-repo',
      'testuser/another-repo',
      'laststance/nsx',
    ]) {
      // Act
      await pressOnCard(page, 'Ship', repository)

      // Assert
      await expect(
        toastWith(page, `${repository} moved to Done`).getByRole('button'),
      ).toHaveText(['Undo'])
    }
  })

  test('a plan an agent changed after the move is refused, the repository stays in Shipped, and the page loads the plan', async ({
    page,
  }) => {
    // Arrange
    await saveV1Plan('laststance/nsx', APPROVED_PLAN)
    await giveStages({ [NSX_ID]: 'Polish' })
    await page.goto('/focus')
    await pressOnCard(page, 'Ship', 'laststance/nsx')
    const markDone = page.getByRole('button', { name: 'Mark v1 Done' })
    await expect(markDone).toBeVisible()
    // An agent ticks the last step
    await saveV1Plan('laststance/nsx', READY_PLAN)

    // Act
    await markDone.click()

    // Assert
    await expect(toastWith(page, 'The v1 plan has changed')).toContainText(
      'laststance/nsx was not marked v1 done. The page loads the current plan.',
    )
    await expect(cardsInShipped(page)).toHaveText(['laststance/nsx'])
    expect(await readStage(NSX_ID)).toBe('Done')
    expect(await readV1Plan('laststance/nsx')).toMatchObject(READY_PLAN)
    expect((await readV1Plan('laststance/nsx')).v1_done_at).toBeNull()
    await expectPlanInDetails(page, 'laststance/nsx', 'v1 · Ready to release')

    // Act: the way on is the same button again
    await pressOnCard(page, 'Reopen', 'laststance/nsx')
    await pressOnCard(page, 'Polish', 'laststance/nsx')
    await pressOnCard(page, 'Ship', 'laststance/nsx')
    await markDone.click()

    // Assert
    await expect(toastWith(page, 'laststance/nsx marked v1 done')).toBeVisible()
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

    test('both buttons stand under the name in the toast, 44px high, also under a name of 100 letters', async ({
      page,
    }) => {
      // Arrange: a card for the repository with the long name
      const longName = `testuser/${'W'.repeat(100)}`
      await useGitHubScenario(page, 'long-name')
      const { error } = await createServiceRoleSupabaseClient()
        .from('repocard')
        .insert({
          board_id: BOARD_IDS.testBoard,
          status_id: STATUS_IDS.planning,
          repo_owner: 'testuser',
          repo_name: 'W'.repeat(100),
          github_repo_id: LONG_NAME_ID,
          order: 9,
        })
      expect(error).toBeNull()
      await saveV1Plan('laststance/nsx', READY_PLAN)
      await saveV1Plan(longName, READY_PLAN)
      await giveStages({ [NSX_ID]: 'Polish', [LONG_NAME_ID]: 'Polish' })
      await page.goto('/focus')

      for (const repository of ['laststance/nsx', longName]) {
        // Act
        await page
          .getByRole('button', { name: `Ship ${repository}`, exact: true })
          .tap()

        // Assert
        const toast = toastWith(page, `${repository} moved to Done`)
        const markDone = toast.getByRole('button', { name: 'Mark v1 Done' })
        await expect(markDone).toBeVisible()
        // In one step: the toast is still sliding in
        const { title, undo, mark } = await toast.evaluate((element) => {
          const measure = (selector: string): DOMRect =>
            element.querySelector(selector)!.getBoundingClientRect().toJSON()
          return {
            title: measure('[data-title]'),
            undo: measure('[data-cancel]'),
            mark: measure('[data-action]'),
          }
        })
        // An ordinary name is read in one line of 19.5px
        if (repository !== longName) expect(title.height).toBeLessThan(26)
        expect(undo.top).toBeGreaterThanOrEqual(title.bottom)
        expect(undo.top).toBe(mark.top)
        expect(undo.height).toBeGreaterThanOrEqual(44)
        expect(mark.height).toBeGreaterThanOrEqual(44)
        // Beside each other at the right end
        expect(undo.left).toBeGreaterThan(0)
        expect(mark.left - undo.right).toBeGreaterThan(0)
        expect(mark.left - undo.right).toBeLessThanOrEqual(12)
        expect(mark.right).toBeGreaterThan(375 - 48)
        expect(mark.right).toBeLessThanOrEqual(375 - 16)
      }

      // Act: with a finger, on the toast of the long name
      await page.getByRole('button', { name: 'Mark v1 Done' }).tap()

      // Assert
      await expect(toastWith(page, 'marked v1 done')).toBeVisible()
      expect(
        (await readV1Plan(longName.toLowerCase())).v1_done_at,
      ).not.toBeNull()
    })
  })
})
