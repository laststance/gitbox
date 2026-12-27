/**
 * Dialogs And Forms E2E Tests
 *
 * What the design critique of 2026-12-23 asked of the dialogs and forms
 * (issue #369), as far as a browser can measure it: the color of a dialog, the
 * space between a label and its field, one height for Board Settings, the
 * cards of the presets in line, and the filters of Add Repositories.
 *
 * Unit tests compute no layout. How the parts look together is for a person.
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { BOARD_IDS, CARD_IDS } from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

/** Waits until a dialog has grown to its size: it starts at 95%. */
async function waitForFullSize(dialog: Locator): Promise<void> {
  await expect(dialog).toBeVisible()
  await dialog.evaluate(async (element) =>
    Promise.all(
      element.getAnimations().map(async (animation) => animation.finished),
    ),
  )
}

/** Pixels between the bottom of one element and the top of the next. */
async function measureGap(upper: Locator, lower: Locator): Promise<number> {
  const upperBox = await upper.boundingBox()
  const lowerBox = await lower.boundingBox()
  if (!upperBox || !lowerBox) throw new Error('One of the two is not drawn')
  return Math.round(lowerBox.y - (upperBox.y + upperBox.height))
}

const openTestBoard = async (page: Page): Promise<void> => {
  await page.goto(`/board/${BOARD_IDS.testBoard}`)
  await expect(page.getByTestId(`repo-card-${CARD_IDS.card1}`)).toBeVisible()
}

test.describe('Dialogs and forms', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  // Value: protects=a dialog is not darker than the cards it covers, and its fields have its own color; fails_when=a dialog takes the color of the page again; why_new=surface-steps.test.ts knows the tokens and not who uses them; seam=the dark theme of the browser; no_claim=dialogs that are not built from ui/dialog.tsx
  test('a dialog has the color of a card in a dark theme, and so has a field in it', async ({
    page,
  }) => {
    // Arrange
    await page.emulateMedia({ colorScheme: 'dark' })
    await openTestBoard(page)
    const readFill = async (locator: Locator): Promise<string> =>
      locator.evaluate((element) => getComputedStyle(element).backgroundColor)
    const cardFill = await readFill(
      page.getByTestId(`repo-card-${CARD_IDS.card5}`).locator('.bg-card'),
    )

    // Act
    await page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByRole('button', { name: 'Add v1 Plan' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Add v1 Plan' })

    // Assert
    expect(await readFill(dialog)).toBe(cardFill)
    expect(
      await readFill(dialog.getByRole('textbox', { name: 'v1 definition' })),
    ).toBe(cardFill)
    expect(await readFill(page.locator('body'))).not.toBe(cardFill)
  })

  // Value: protects=a label belongs to its field and does not stick to it; fails_when=the label is inline again and the space of the form does nothing to it (3px); why_new=no test measured a form; seam=none; no_claim=forms that place their label themselves
  test('a label stands 8px above its field in Add Column', async ({ page }) => {
    // Arrange
    await openTestBoard(page)

    // Act
    await page.getByRole('button', { name: 'Add Column', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add Column' })
    await waitForFullSize(dialog)

    // Assert
    expect(
      await measureGap(
        dialog.locator('label[for="status-name"]'),
        dialog.getByRole('textbox', { name: 'Name' }),
      ),
    ).toBe(8)
  })

  // Value: protects=Board Settings does not jump when another tab is chosen, and each panel has one main action; fails_when=a panel grows taller than the space kept for it, or a second button is filled; why_new=the tests of the tabs look at their content; seam=1440px, where the dialog is not cut off; no_claim=a phone, where the dialog scrolls
  test('Board Settings keeps its height on every tab, with one filled button for each', async ({
    page,
  }) => {
    // Arrange
    await page.setViewportSize({ width: 1440, height: 1100 })
    await openTestBoard(page)
    await openBoardSettings(page)
    const dialog = page.getByRole('dialog')
    await waitForFullSize(dialog)

    // Act
    const seen: { tab: string; height: number; filled: string[] }[] = []
    for (const tab of ['General', 'Cards', 'Danger Zone']) {
      await dialog.getByRole('tab', { name: tab }).click()
      await expect(dialog.getByRole('tabpanel', { name: tab })).toBeVisible()
      seen.push({
        tab,
        height: Math.round((await dialog.boundingBox())!.height),
        filled: await dialog
          .locator('button.bg-primary:visible, button.bg-destructive:visible')
          .filter({ hasText: /\w/ })
          .allInnerTexts(),
      })
    }

    // Assert
    const [general] = seen
    expect(seen).toEqual([
      { tab: 'General', height: general?.height, filled: ['Rename'] },
      { tab: 'Cards', height: general?.height, filled: ['Save Settings'] },
      { tab: 'Danger Zone', height: general?.height, filled: ['Delete Board'] },
    ])
  })

  // Value: protects=the presets of New Board can be compared side by side; fails_when=a preset with fewer columns sits lower than its neighbors again (8px); why_new=no test measured them; seam=none; no_claim=the text of the presets
  test('the names of the presets in one row stand on one line, and Create Board is wider than Cancel', async ({
    page,
  }) => {
    // Act
    await page.goto('/boards/new')
    const presets = page.getByRole('radio')
    await expect(presets.first()).toBeVisible()

    // Assert: the first line of each preset, against the top of its own card
    const offsets = await presets.evaluateAll((cards) =>
      cards.map((card) =>
        Math.round(
          card.firstElementChild!.getBoundingClientRect().top -
            card.getBoundingClientRect().top,
        ),
      ),
    )
    expect(new Set(offsets)).toEqual(new Set([offsets[0]]))

    const cancel = await page
      .getByRole('button', { name: 'Cancel' })
      .boundingBox()
    const create = await page
      .getByRole('button', { name: 'Create Board' })
      .boundingBox()
    expect(create!.width).toBeGreaterThan(cancel!.width * 2)
  })

  // Value: protects=the name of an organization can be read in the filter of Add Repositories; fails_when="Visibility" takes the room again (330px of 446px) and the organization is cut to "All…"; why_new=the tests pick filters by their names; seam=none; no_claim=a very long organization name
  test('the filter of the organizations has the room, and the controls are 36px high', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)

    // Act
    await page
      .getByRole('button', { name: 'Add Repositories', exact: true })
      .click()
    const organization = page.getByRole('combobox', {
      name: 'Organization filter',
    })
    await expect(organization).toHaveText('All Organizations')
    // Until the repositories are there a note stands in the same row
    await expect(
      page.getByRole('listbox', { name: 'Repository options' }),
    ).toBeVisible()
    await expect(page.getByText('Loading GitHub data...')).toHaveCount(0)

    // Assert
    const boxes = await Promise.all(
      [
        page.getByPlaceholder('Search repositories...'),
        organization,
        page.getByRole('combobox', { name: 'Visibility filter' }),
      ].map(async (locator) => locator.boundingBox()),
    )
    expect(boxes.map((box) => Math.round(box!.height))).toEqual([36, 36, 36])
    expect(boxes[1]!.width).toBeGreaterThan(boxes[2]!.width * 2)
    expect(
      await organization
        .locator('span')
        .first()
        .evaluate((text) => text.scrollWidth - text.clientWidth),
    ).toBeLessThanOrEqual(0)
  })

  // Value: protects=who fills in a v1 plan sees which step is which; fails_when=the inputs are named for a screen reader only; why_new=the other tests find them by that name; seam=none; no_claim=none
  test('the steps of the v1 plan dialog have labels one can see and press', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByRole('button', { name: 'Add v1 Plan' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Add v1 Plan' })

    // One line each, and the inputs beside them line up
    const rows = await dialog
      .getByRole('textbox', { name: /^Step \d$/ })
      .evaluateAll((inputs) =>
        inputs.map((input) => {
          const [label] = (input as HTMLInputElement).labels ?? []
          return {
            labelText: label?.textContent,
            labelHeight: (label as HTMLElement).offsetHeight,
            left: Math.round(input.getBoundingClientRect().left),
          }
        }),
      )
    const [first] = rows
    expect(rows).toEqual([
      { ...first, labelText: 'Step 1' },
      { ...first, labelText: 'Step 2' },
      { ...first, labelText: 'Step 3' },
    ])
    expect(first?.labelHeight).toBeLessThan(20)

    // Act
    await dialog.getByText('Step 2', { exact: true }).click()

    // Assert
    await expect(dialog.getByRole('textbox', { name: 'Step 2' })).toBeFocused()
  })
})
