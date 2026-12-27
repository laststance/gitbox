/**
 * V1 Plan E2E Tests
 *
 * A v1 plan says when a repository is finished. An agent writes it as a draft
 * while the board is open somewhere, or the owner writes it in the dialog of
 * the card. The owner approves it, ticks its steps, marks the repository v1
 * done, edits and clears the plan on the card, and in the dialog puts a plan
 * in another state, a done one included. These tests walk those paths on a
 * real board and a real database, and press Approve on a card that is out of
 * date.
 *
 * The agent's side is in `mcp-api.spec.ts`, the focus and the presses while an
 * answer is on its way in `V1Block.stories.tsx`.
 */

import { expect, test } from '../fixtures/coverage'
import { cdpCardToColumnDragAndDrop } from '../helpers/cdp-drag'
import {
  BOARD_IDS,
  CARD_IDS,
  STATUS_IDS,
  resetCardPositions,
} from '../helpers/db-query'
import {
  readV1PlanOfCard5,
  removeV1PlanOfCard5,
  saveV1PlanOfCard5,
  type StoredV1Plan,
} from '../helpers/v1-plan'

/** A plan marked v1 done, as the database holds it. */
const DONE_PLAN = {
  v1_definition: 'A React app keeps its state in the URL.',
  v1_steps: [{ text: 'pnpm test passes', done: true }],
  v1_proof_url: null,
  v1_release_url:
    'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
  v1_approved_at: '2026-12-26T12:00:00+00:00',
  // Noon: the 28th in the time zone of every machine that runs this
  v1_done_at: '2026-12-28T12:00:00+00:00',
} satisfies StoredV1Plan

test.describe('V1 plan on a card', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(removeV1PlanOfCard5)
  test.afterEach(removeV1PlanOfCard5)

  test('the owner approves a draft, ticks its steps, marks v1 done and clears the plan', async ({
    page,
  }) => {
    // Arrange: an agent wrote a draft
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [
        { text: 'README.md shows the install command', done: false },
        { text: 'pnpm test passes', done: false },
      ],
      v1_proof_url:
        'https://github.com/laststance/use-app-state/actions/runs/1',
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)
    const block = card.getByTestId('v1-block')
    await expect(block.getByText('Draft', { exact: true })).toBeVisible()
    await expect(block.getByRole('checkbox')).toHaveCount(0)
    await expect(block.getByRole('link', { name: 'Proof' })).toHaveAttribute(
      'href',
      'https://github.com/laststance/use-app-state/actions/runs/1',
    )

    // Act and assert: approved, with both steps left
    await block.getByRole('button', { name: 'Approve' }).click()
    await expect(block).toContainText('v1 · 2 left')

    // Each tick counts down
    await block
      .getByRole('checkbox', { name: 'README.md shows the install command' })
      .click()
    await expect(block).toContainText('v1 · 1 left')
    await block.getByRole('checkbox', { name: 'pnpm test passes' }).click()
    await expect(block).toContainText('v1 · Ready to release')

    // The work ends in one line, and a reload shows the same
    await block.getByRole('button', { name: 'Mark v1 Done' }).click()
    await expect(block).toHaveText(/^v1 done · [A-Z][a-z]{2} \d{1,2}, \d{4}$/)
    expect(await readV1PlanOfCard5()).toMatchObject({
      v1_steps: [
        { text: 'README.md shows the install command', done: true },
        { text: 'pnpm test passes', done: true },
      ],
      v1_release_url: null,
      v1_approved_at: expect.any(String),
      v1_done_at: expect.any(String),
    })
    await page.reload()
    await expect(block).toHaveText(/^v1 done · /)

    // Clearing asks first, and Cancel puts the focus back on the card
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Clear v1 Plan' }).click()
    const confirmation = page.getByRole('alertdialog')
    await expect(confirmation).toContainText('Clear v1 Plan?')
    await confirmation.getByRole('button', { name: 'Cancel' }).click()
    await expect(
      page.locator(`[data-repo-card-id="${CARD_IDS.card5}"]`),
    ).toBeFocused()
    await expect(block).toBeVisible()

    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Clear v1 Plan' }).click()
    await confirmation.getByRole('button', { name: 'Clear v1 Plan' }).click()
    await expect(block).toHaveCount(0)
    expect(await readV1PlanOfCard5()).toEqual({
      v1_definition: null,
      v1_steps: [],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  test('Approve on a card that is out of date approves nothing and shows the draft that is stored', async ({
    page,
  }) => {
    // Arrange: the card shows the first wording
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'pnpm test passes', done: false }],
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const block = page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByTestId('v1-block')
    await expect(block).toContainText('A React app keeps its state in the URL.')
    // An agent rewrites the draft meanwhile
    await saveV1PlanOfCard5({
      v1_definition: 'A React app shares its state by a link.',
      v1_steps: [{ text: 'docs/links.md exists', done: false }],
    })

    // Act
    await block.getByRole('button', { name: 'Approve' }).click()

    // Assert: the owner approved no plan the card did not show
    await expect(page.getByText('The v1 plan has changed')).toBeVisible()
    await expect(block).toContainText('A React app shares its state by a link.')
    await expect(block.getByText('Draft', { exact: true })).toBeVisible()
    expect((await readV1PlanOfCard5()).v1_approved_at).toBeNull()

    // The plan on the card is the stored one now, and can be approved
    await block.getByRole('button', { name: 'Approve' }).click()
    await expect(block).toContainText('v1 · 1 left')
    expect((await readV1PlanOfCard5()).v1_approved_at).not.toBeNull()
  })

  test('the owner writes a plan on a card that has none, and it is there after a reload', async ({
    page,
  }) => {
    // Arrange: nothing is saved for the repository
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)

    // Act
    await card.getByRole('button', { name: 'Add v1 Plan' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add v1 Plan' })
    await dialog
      .getByRole('textbox', { name: 'v1 definition' })
      .fill('A React app keeps its state in the URL.')
    await dialog
      .getByRole('textbox', { name: 'Step 1' })
      .fill('README.md shows the install command')
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert: the card shows the draft and has the focus
    await expect(dialog).toHaveCount(0)
    const block = card.getByTestId('v1-block')
    await expect(block.getByText('Draft', { exact: true })).toBeVisible()
    await expect(
      page.locator(`[data-repo-card-id="${CARD_IDS.card5}"]`),
    ).toBeFocused()

    await page.reload()
    await expect(block).toContainText('A React app keeps its state in the URL.')
    await expect(block).toContainText('README.md shows the install command')
    expect(await readV1PlanOfCard5()).toEqual({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'README.md shows the install command', done: false }],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  test('an approved plan saved as a draft has no approval and keeps its ticked step', async ({
    page,
  }) => {
    // Arrange
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [
        { text: 'README.md shows the install command', done: true },
        { text: 'pnpm test passes', done: false },
      ],
      v1_approved_at: '2026-12-26T09:00:00+00:00',
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const block = page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByTestId('v1-block')
    await expect(block).toContainText('v1 · 1 left')

    // Act: the open step is rewritten and the approval taken back
    await block.getByRole('button', { name: 'Edit v1 Plan' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(dialog.getByRole('radio', { name: 'Approved' })).toBeChecked()
    await dialog
      .getByRole('textbox', { name: 'Step 2' })
      .fill('docs/links.md exists')
    await dialog.getByRole('radio', { name: 'Draft' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert
    await expect(dialog).toHaveCount(0)
    await expect(block.getByText('Draft', { exact: true })).toBeVisible()
    await expect(block.getByRole('checkbox')).toHaveCount(0)
    await expect(
      block.getByText('README.md shows the install command'),
    ).toHaveCSS('text-decoration-line', 'line-through')
    expect(await readV1PlanOfCard5()).toMatchObject({
      v1_steps: [
        { text: 'README.md shows the install command', done: true },
        { text: 'docs/links.md exists', done: false },
      ],
      v1_approved_at: null,
    })
  })

  test('a done plan is reopened from the menu of its card and shows its steps again', async ({
    page,
  }) => {
    // Arrange: marked done a while ago, with its release
    await saveV1PlanOfCard5(DONE_PLAN)
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)
    const block = card.getByTestId('v1-block')
    await expect(block).toHaveText(/^v1 done · Dec 28, 2026/)
    await expect(block.getByRole('checkbox')).toHaveCount(0)

    // Act
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Edit v1 Plan' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(
      dialog.getByRole('textbox', { name: 'v1 definition' }),
    ).toHaveValue('A React app keeps its state in the URL.')
    await expect(dialog.getByRole('radio', { name: 'v1 done' })).toBeChecked()
    await dialog.getByRole('radio', { name: 'Approved' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert: the step is there again, ticked, and nothing says done
    await expect(dialog).toHaveCount(0)
    await expect(block).toContainText('v1 · Ready to release')
    await expect(
      block.getByRole('checkbox', { name: 'pnpm test passes' }),
    ).toBeChecked()
    const stored = await readV1PlanOfCard5()
    expect(stored).toMatchObject({ v1_done_at: null, v1_release_url: null })
    // A new approval, not the one from before the plan was done
    expect(stored.v1_approved_at).not.toBe(DONE_PLAN.v1_approved_at)

    await page.reload()
    await expect(block).toContainText('v1 · Ready to release')
  })

  test('the text of a done plan is corrected and the repository stays done', async ({
    page,
  }) => {
    // Arrange
    await saveV1PlanOfCard5(DONE_PLAN)
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)
    const block = card.getByTestId('v1-block')
    await expect(block).toHaveText(/^v1 done · Dec 28, 2026/)

    // Act: the state is left at v1 done
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Edit v1 Plan' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit v1 Plan' })
    await dialog
      .getByRole('textbox', { name: 'v1 definition' })
      .fill('A React app shares its state by a link.')
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert: the same day and the same release
    await expect(dialog).toHaveCount(0)
    await expect(block).toHaveText(/^v1 done · Dec 28, 2026/)
    await expect(block.getByRole('link', { name: 'Release' })).toHaveAttribute(
      'href',
      DONE_PLAN.v1_release_url,
    )
    expect(await readV1PlanOfCard5()).toEqual({
      ...DONE_PLAN,
      v1_definition: 'A React app shares its state by a link.',
    })
  })

  test('Clear v1 Plan asks before it clears a draft', async ({ page }) => {
    // Arrange
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'pnpm test passes', done: false }],
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card5}`)
    await expect(card.getByTestId('v1-block')).toBeVisible()

    // Act
    await card.getByTestId(`overflow-menu-trigger-${CARD_IDS.card5}`).click()
    await page.getByRole('menuitem', { name: 'Clear v1 Plan' }).click()

    // Assert: nothing is cleared until the question is answered
    const confirmation = page.getByRole('alertdialog')
    await expect(confirmation).toContainText(
      'its definition and its steps. Its note, links and comment are kept.',
    )
    await expect(card.getByTestId('v1-block')).toBeVisible()

    await confirmation.getByRole('button', { name: 'Clear v1 Plan' }).click()
    await expect(card.getByTestId('v1-block')).toHaveCount(0)
    await expect(
      card.getByRole('button', { name: 'Add v1 Plan' }),
    ).toBeVisible()
    expect((await readV1PlanOfCard5()).v1_definition).toBeNull()
  })

  test.describe('in Compact Mode', () => {
    test.use({ hasTouch: true })
    // Before the page's own script reads the stored settings
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() =>
        localStorage.setItem(
          'gitbox-state',
          JSON.stringify({ state: { settings: { compactMode: true } } }),
        ),
      )
    })

    // Value: protects=a board in Compact Mode shows an approved plan as one line and still lets the owner tick a step; fails_when=the block is drawn whole, closes when the answer of a change arrives, or a press on its title picks the card up or opens the note; why_new=the stories have no board and no server; seam=none; no_claim=how the line looks
    test('an approved plan is one button, which opens the rest and keeps it open after a tick', async ({
      page,
    }) => {
      // Arrange
      await saveV1PlanOfCard5({
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'README.md shows the install command', done: false },
          { text: 'pnpm test passes', done: false },
        ],
        v1_approved_at: '2026-12-26T12:00:00+00:00',
      })
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      await expect(page.locator('html')).toHaveAttribute(
        'data-density',
        'compact',
      )
      const block = page
        .getByTestId(`repo-card-${CARD_IDS.card5}`)
        .getByTestId('v1-block')
      const title = block.getByRole('button', { name: /^v1 · / })
      await expect(title).toHaveText('v1 · 2 left')
      await expect(title).toHaveAttribute('aria-expanded', 'false')
      await expect(block.getByRole('checkbox')).toHaveCount(0)

      // Act: a finger opens it, and ticks a step
      await title.tap()
      await block.getByRole('checkbox', { name: 'pnpm test passes' }).tap()

      // Assert: stored, and still open
      await expect(title).toHaveText('v1 · 1 left')
      await expect(title).toHaveAttribute('aria-expanded', 'true')
      await expect(block.getByRole('checkbox')).toHaveCount(2)
      expect((await readV1PlanOfCard5()).v1_steps).toEqual([
        { text: 'README.md shows the install command', done: false },
        { text: 'pnpm test passes', done: true },
      ])
      await expect(page.getByRole('dialog')).toHaveCount(0)

      // Act + Assert: the second press closes it, with the keyboard
      await title.focus()
      await page.keyboard.press('Enter')
      await expect(title).toHaveAttribute('aria-expanded', 'false')
      await expect(title).toBeFocused()
      await expect(block.getByRole('checkbox')).toHaveCount(0)

      // Open or closed is not stored
      await page.keyboard.press('Enter')
      await expect(block.getByRole('checkbox')).toHaveCount(2)
      await page.reload()
      await expect(title).toHaveAttribute('aria-expanded', 'false')
    })

    // Value: protects=a draft is not hidden behind a press: it waits for the owner; fails_when=every plan is one button in Compact Mode; why_new=as above; seam=none; no_claim=none
    test('a draft stays whole and can be approved, which makes it one button', async ({
      page,
    }) => {
      // Arrange
      await saveV1PlanOfCard5({
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'pnpm test passes', done: false }],
      })
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      const block = page
        .getByTestId(`repo-card-${CARD_IDS.card5}`)
        .getByTestId('v1-block')
      await expect(
        block.getByText('A React app keeps its state in the URL.'),
      ).toBeVisible()

      // Act
      await block.getByRole('button', { name: 'Approve' }).click()

      // Assert
      await expect(block.getByRole('button')).toHaveText(['v1 · 1 left'])
      expect((await readV1PlanOfCard5()).v1_approved_at).not.toBeNull()
    })
  })

  test.describe('on a board that fits the window', () => {
    // Card 5 is the last of its column. A drag needs it and the column it
    // goes to on screen at once
    test.use({ viewport: { width: 1600, height: 1400 } })

    test.afterEach(resetCardPositions)

    test('a card that is dragged to another column keeps the plan as it was approved', async ({
      page,
    }) => {
      // Arrange: approved here, so the page was sent with the draft
      await saveV1PlanOfCard5({
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'pnpm test passes', done: false }],
      })
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      const block = page
        .getByTestId(`repo-card-${CARD_IDS.card5}`)
        .getByTestId('v1-block')
      await block.getByRole('button', { name: 'Approve' }).click()
      await expect(block).toContainText('v1 · 1 left')

      // Act
      await cdpCardToColumnDragAndDrop(
        page,
        CARD_IDS.card5,
        STATUS_IDS.mvpRelease,
      )

      // Assert: a card in another column is mounted anew
      await expect(
        page
          .getByTestId(`status-column-${STATUS_IDS.mvpRelease}`)
          .getByTestId('v1-block'),
      ).toContainText('v1 · 1 left')
    })
  })
})
