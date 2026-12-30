/**
 * Title of a Card as a Link E2E Tests
 *
 * The owner and the name on a card are one link: to the first saved link of
 * the type Website, else to the website given on GitHub, else to the GitHub
 * page. Set Website in the card's menu changes it.
 *
 * The title stays a place the card is dragged by, and a press that lifted the
 * card must not open the link. During a drag the copy of the card lies over
 * the title and takes the click of a finger that goes up; after Escape the
 * copy is gone and the browser sends the click to the link. So these tests use
 * a real mouse and a real finger and look at the tabs that open.
 *
 * No test asks a host outside this machine: every address is answered here.
 *
 * @see src/components/Board/find-title-url.ts
 * @see src/lib/utils/ignore-click-after-lift.ts
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import { dropOnBoard, openTestBoard } from '../helpers/board-at-rest'
import {
  CARD_IDS,
  PROJECT_INFO_IDS,
  STATUS_IDS,
  createServiceRoleSupabaseClient,
  querySingle,
  resetProjectInfoLinks,
  resetProjectInfoNotes,
  resetRepoCards,
} from '../helpers/db-query'
import { boxAtRest, restFingerOn } from '../helpers/slip-and-rest'

/** The link in the title of a card. */
const titleOf = (page: Page, cardId: string): Locator =>
  page
    .getByTestId(`repo-card-${cardId}`)
    .getByTestId('repo-name')
    .getByRole('link')

/**
 * The addresses of the tabs that were opened from the board, the first one
 * first. Asked of the context and not collected from its events: a tab whose
 * answer comes from this test has arrived before a listener is on it.
 */
const listTabs = (board: Page): string[] =>
  board
    .context()
    .pages()
    .filter((tab) => tab !== board)
    .map((tab) => tab.url())

/**
 * Checks that nothing was opened so far, and that the title opens again.
 *
 * The tab of a click that was not kept back can come late, and a test that
 * counts tabs takes it for the one it waits for. So the title of another card
 * is pressed first: with a tab too many the list never is what is expected.
 *
 * @param board - The board page.
 * @param press - Clicks or taps a title.
 */
async function expectNothingOpenedYet(
  board: Page,
  press: (title: Locator) => Promise<void>,
): Promise<void> {
  await press(titleOf(board, CARD_IDS.card2))
  await expect
    .poll(() => listTabs(board))
    .toEqual(['https://github.com/testuser/another-repo'])
  await press(titleOf(board, CARD_IDS.card1))
  await expect
    .poll(() => listTabs(board))
    .toEqual([
      'https://github.com/testuser/another-repo',
      'https://github.com/testuser/test-repo',
    ])
}

/** Chooses Set Website in the menu of a card. */
async function openSetWebsite(page: Page, cardId: string): Promise<Locator> {
  await page.getByTestId(`overflow-menu-trigger-${cardId}`).click()
  await page.getByRole('menuitem', { name: 'Set Website' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set Website' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Waits until the copy of a dragged card, whose title is no link, is gone. */
const expectNoDragCopy = async (page: Page): Promise<void> =>
  expect(page.locator('[data-testid="repo-name"]:not(:has(a))')).toHaveCount(0)

test.describe('Title of a card', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async ({ context }) => {
    await resetRepoCards()
    await resetProjectInfoLinks()
    // Every host the titles lead to
    await context.route(
      /^https:\/\/(github\.com|test-repo\.dev|website\.example\.com)\//,
      async (route) =>
        route.fulfill({ contentType: 'text/html', body: '<h1>Website</h1>' }),
    )
  })

  test.afterEach(async () => {
    await resetRepoCards()
    await resetProjectInfoLinks()
    await resetProjectInfoNotes()
  })

  test('opens the GitHub page in a new tab, and the website given on GitHub once the card was refreshed', async ({
    page,
  }) => {
    // Arrange: the seeded card has no website yet
    await openTestBoard(page)
    const title = titleOf(page, CARD_IDS.card1)

    // Act and assert: the owner is part of the link
    await title.getByText('testuser').click()
    await expect
      .poll(() => listTabs(page))
      .toEqual(['https://github.com/testuser/test-repo'])

    await page.getByTestId(`overflow-menu-trigger-${CARD_IDS.card1}`).click()
    await page.getByRole('menuitem', { name: 'Refresh from GitHub' }).click()
    await expect(title).toHaveAttribute('href', 'https://test-repo.dev/')
    await title.click()
    await expect
      .poll(() => listTabs(page))
      .toEqual([
        'https://github.com/testuser/test-repo',
        'https://test-repo.dev/',
      ])
  })

  test('opens the address saved with Set Website, and the GitHub page again after an empty one', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const title = titleOf(page, CARD_IDS.card3)

    // Act
    const dialog = await openSetWebsite(page, CARD_IDS.card3)
    await dialog
      .getByRole('textbox', { name: 'Website' })
      .fill('https://website.example.com')
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert: without a reload, with the focus back on the card
    await expect(dialog).toBeHidden()
    await expect(
      page.locator(`[data-repo-card-id="${CARD_IDS.card3}"]`),
    ).toBeFocused()
    await title.click()
    await expect
      .poll(() => listTabs(page))
      .toEqual(['https://website.example.com/'])
    expect(
      await querySingle('projectinfo', { id: PROJECT_INFO_IDS.projinfo3 }),
    ).toMatchObject({
      links: [{ type: 'website', url: 'https://website.example.com/' }],
    })

    // Act: saved empty, after a reload
    await openTestBoard(page)
    await expect(title).toHaveAttribute('href', 'https://website.example.com/')
    const secondDialog = await openSetWebsite(page, CARD_IDS.card3)
    await secondDialog.getByRole('textbox', { name: 'Website' }).fill('')
    await secondDialog.getByRole('button', { name: 'Save' }).click()

    // Assert
    await expect(title).toHaveAttribute(
      'href',
      'https://github.com/laststance/create-react-app-vite',
    )
    expect(
      await querySingle('projectinfo', { id: PROJECT_INFO_IDS.projinfo3 }),
    ).toMatchObject({ links: [] })
  })

  test('opens a Website link that was added in the note dialog, without a reload', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    await page
      .getByTestId(`repo-card-${CARD_IDS.card3}`)
      .getByRole('button', { name: 'Open note', exact: true })
      .click()
    const dialog = page.getByTestId('note-modal')
    await expect(dialog).toBeVisible()

    // Act
    await dialog.getByTestId('add-url-button').click()
    await dialog.getByTestId('link-type-combobox-trigger').click()
    await page.getByTestId('link-type-option-website').click()
    await dialog
      .getByTestId('url-input-0')
      .fill('https://website.example.com/docs')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()

    // Assert
    await expect(titleOf(page, CARD_IDS.card3)).toHaveAttribute(
      'href',
      'https://website.example.com/docs',
    )
  })

  test('opens the website another tab saved while the note dialog was open, once that dialog is saved', async ({
    page,
  }) => {
    // Arrange: the board and the dialog were read before the website was saved
    await openTestBoard(page)
    await page
      .getByTestId(`repo-card-${CARD_IDS.card3}`)
      .getByRole('button', { name: 'Open note', exact: true })
      .click()
    const dialog = page.getByTestId('note-modal')
    await expect(dialog).toBeVisible()
    const { error } = await createServiceRoleSupabaseClient()
      .from('projectinfo')
      .update({
        links: [{ type: 'website', url: 'https://website.example.com' }],
      })
      .eq('id', PROJECT_INFO_IDS.projinfo3)
    expect(error).toBeNull()

    // Act: a link that is no website
    await dialog.getByTestId('add-url-button').click()
    await dialog
      .getByTestId('url-input-0')
      .fill('https://vercel.com/laststance')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()

    // Assert
    await expect(titleOf(page, CARD_IDS.card3)).toHaveAttribute(
      'href',
      'https://website.example.com/',
    )
  })

  test('moves the card and opens nothing when the mouse drags it by the title', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const title = titleOf(page, CARD_IDS.card1)
    const from = await boxAtRest(title)
    // The first column: the board scrolls while a card is held near its right
    // edge, and how far depends on how busy the machine is
    const target = page.getByTestId(`sortable-column-${STATUS_IDS.pending}`)
    const to = (await target.boundingBox())!

    // Act
    await dropOnBoard(page, `repo-card-${CARD_IDS.card1}`, async () => {
      await page.mouse.move(from.x + 10, from.y + 10)
      await page.mouse.down()
      await page.mouse.move(from.x + 30, from.y + 20, { steps: 5 })
      await page.mouse.move(to.x + to.width / 2, to.y + 120, { steps: 15 })
      await page.mouse.up()
    })

    // Assert
    await expect(
      target.getByTestId(`repo-card-${CARD_IDS.card1}`),
    ).toBeVisible()
    await expectNothingOpenedYet(page, async (link) => link.click())
  })

  test('opens nothing when the button goes up over the title after Escape has put the card back', async ({
    page,
  }) => {
    // Arrange
    await openTestBoard(page)
    const title = titleOf(page, CARD_IDS.card1)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    const { x, y } = await boxAtRest(title)

    // Act
    await page.mouse.move(x + 10, y + 10)
    await page.mouse.down()
    await page.mouse.move(x + 30, y + 10, { steps: 5 })
    await expect(card).toHaveCSS('opacity', '0.5')
    await page.keyboard.press('Escape')
    // The copy of the card covers the title until it has flown back. Released
    // earlier, the button would never go up over the link
    await expectNoDragCopy(page)
    await expect(card).toHaveCSS('opacity', '1')
    await page.mouse.move(x + 11, y + 10)
    await page.mouse.up()

    // Assert
    await expectNothingOpenedYet(page, async (link) => link.click())
  })

  test('opens for Enter after a drag, with no press in between', async ({
    page,
  }) => {
    // Arrange: lifted by the title and put back in its place
    await openTestBoard(page)
    const title = titleOf(page, CARD_IDS.card1)
    const { x, y } = await boxAtRest(title)
    await page.mouse.move(x + 10, y + 10)
    await page.mouse.down()
    await page.mouse.move(x + 30, y + 10, { steps: 5 })
    await page.mouse.up()
    await expectNoDragCopy(page)

    // Act
    await title.focus()
    await page.keyboard.press('Enter')

    // Assert
    await expect
      .poll(() => listTabs(page))
      .toEqual(['https://github.com/testuser/test-repo'])
    await expect(page.getByTestId('note-modal')).toBeHidden()
  })

  test.describe('under a finger', () => {
    test.use({ hasTouch: true })

    test('lifts the card and opens nothing for a finger that rests, and opens for a tap', async ({
      page,
    }) => {
      // Arrange
      await openTestBoard(page)
      const title = titleOf(page, CARD_IDS.card1)
      const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)

      // Act: the finger is on the link, not on the empty part of its row
      await restFingerOn(page, title, async () => {
        await expect(card).toHaveCSS('opacity', '0.5')
      })
      await expect(card).toHaveCSS('opacity', '1')
      await expectNoDragCopy(page)

      // Assert
      await expectNothingOpenedYet(page, async (link) => link.tap())
    })
  })
})
