/**
 * Toasts Over An Open Dialog E2E Tests
 *
 * A toast often says what comes next ("Undo", "Reload page"). While a modal
 * dialog was open nobody could press it: Radix takes presses from the whole
 * page, a press that got through closed the dialog, and the focus trap took
 * the keyboard back (issue #356). These tests use a toast over a dialog with
 * the mouse, a finger, the keyboard and by its role, and close the dialog the
 * ways it still closes.
 *
 * Only a browser knows which element a press lands on and what is hidden from
 * a screen reader.
 *
 * @see src/components/ui/toast-in-dialog.tsx
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  createServiceRoleSupabaseClient,
  querySupabase,
  resetBoardSettings,
  resetRepoCards,
  TEST_USER_ID,
} from '../helpers/db-query'
import { openBoardSettings } from '../helpers/open-board-settings'

/** GitHub id of the mock repository `laststance/nsx`. */
const NSX_ID = 5

async function resetStages(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .eq('user_id', TEST_USER_ID)
  if (error) throw new Error(`resetStages failed: ${error.message}`)
}

async function readStage(): Promise<string | undefined> {
  const [row] = await querySupabase<{ stage: string }>('repository_portfolio', {
    user_id: TEST_USER_ID,
    github_repo_id: NSX_ID,
  })
  return row?.stage
}

/** The toast that holds a text. */
const toastWith = (page: Page, text: string): Locator =>
  page.locator('[data-sonner-toast]').filter({ hasText: text })

/**
 * The list Alt+T leads to. Its toasts lie outside of its box, which has no
 * height, so Playwright counts it as hidden.
 */
const toastList = (page: Page): Locator =>
  page.locator('[data-sonner-toaster]').filter({ visible: false })

/**
 * Opens the details of a repository on Repository Inbox and gives it the stage
 * `Active` there, which brings a toast with "Undo" while the details are open.
 */
async function chooseStageInDetails(page: Page): Promise<{
  details: Locator
  toast: Locator
}> {
  await page.goto('/inbox?repo=laststance/nsx')
  const details = page.getByRole('dialog', { name: 'laststance/nsx' })
  await expect(details).toBeVisible()
  await details
    .getByRole('combobox', { name: 'Stage of laststance/nsx' })
    .click()
  await page.getByRole('option', { name: 'Active', exact: true }).click()
  const toast = toastWith(page, 'laststance/nsx moved to Active')
  await expect(toast).toBeVisible()
  return { details, toast }
}

/** "Undo" worked: the stage is the old one, and the details are still open. */
async function expectUndone(page: Page, details: Locator): Promise<void> {
  await expect(toastWith(page, 'laststance/nsx moved to Inbox')).toBeVisible()
  await expect.poll(readStage).toBe('Inbox')
  await expect(details).toBeVisible()
  await expect(
    details.getByRole('combobox', { name: 'Stage of laststance/nsx' }),
  ).toHaveText('Inbox')
}

test.describe('A toast over an open dialog', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetStages)
  test.afterAll(resetStages)

  // Value: protects="Undo" works while the details are open, and they stay open; fails_when=the toaster has no pointer events of its own again, or the press counts as one outside; why_new=no test pressed a toast over a dialog; seam=none; no_claim=none
  test('"Undo" can be pressed with the mouse and the details stay open', async ({
    page,
  }) => {
    // Arrange
    const { details, toast } = await chooseStageInDetails(page)

    // Act: by its role, which finds nothing that is hidden from a screen reader
    await toast.getByRole('button', { name: 'Undo' }).click()

    // Assert
    await expectUndone(page, details)
  })

  // Value: protects=the same with the keyboard: Alt+T leads to the toasts, and the focus comes back into the dialog; fails_when=the focus trap of the dialog takes the focus back at once, as it does when the focus scope is installed in two versions; why_new=happy-dom has no order of Tab; seam=none; no_claim=none
  test('"Undo" can be reached with Alt+T and Tab, and the focus returns to the details', async ({
    page,
  }) => {
    // Arrange
    const { details, toast } = await chooseStageInDetails(page)
    const stageSelect = details.getByRole('combobox', {
      name: 'Stage of laststance/nsx',
    })
    await expect(stageSelect).toBeFocused()

    // Act
    await page.keyboard.press('Alt+KeyT')
    await expect(toastList(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(toast).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(toast.getByRole('button', { name: 'Undo' })).toBeFocused()
    await page.keyboard.press('Enter')

    // Assert: the focus is back where it was, although a toast is still there
    await expectUndone(page, details)
    await expect(stageSelect).toBeFocused()
  })

  // Value: protects=Escape belongs to the topmost layer: on a toast it goes back to the dialog, and only the next one closes the dialog; fails_when=Radix gets the key; why_new=as above; seam=none; no_claim=none
  test('Escape on a toast goes back to the details, the next one closes them', async ({
    page,
  }) => {
    // Arrange
    const { details } = await chooseStageInDetails(page)
    await page.keyboard.press('Alt+KeyT')
    await expect(toastList(page)).toBeFocused()

    // Act
    await page.keyboard.press('Escape')

    // Assert
    await expect(
      details.getByRole('combobox', { name: 'Stage of laststance/nsx' }),
    ).toBeFocused()
    await expect(details).toBeVisible()

    // Act + Assert
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
  })

  // Value: protects=who goes on typing after "Undo" keeps the cursor when the toasts leave; fails_when=a press moves the focus to a toast: Sonner remembers where it came from and puts it there when the last toast is gone, and the letters typed next choose a stage; why_new=the tests above end while a toast is still there; seam=the clock is moved on; no_claim=none
  test('text typed after "Undo" stays in its field when the last toast has left', async ({
    page,
  }) => {
    // Arrange
    await page.clock.install()
    const { details, toast } = await chooseStageInDetails(page)
    await toast.getByRole('button', { name: 'Undo' }).click()
    await expectUndone(page, details)
    const nextAction = details.getByRole('textbox', { name: 'Next action' })
    await nextAction.click()
    await page.keyboard.type('Write the ')

    // Act
    await page.clock.runFor(10_000)
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
    await page.keyboard.type('docs')

    // Assert
    await expect(nextAction).toHaveValue('Write the docs')
    expect(await readStage()).toBe('Inbox')
  })

  // Value: protects=one press is enough to go on from a toast to a field; fails_when=Sonner gives the focus back while the browser moves it, and the browser drops its own move; why_new=the tests above leave a toast with a key; seam=none; no_claim=none
  test('a press into a field while a toast has the focus puts the cursor there', async ({
    page,
  }) => {
    // Arrange
    const { details } = await chooseStageInDetails(page)
    await page.keyboard.press('Alt+KeyT')
    await expect(toastList(page)).toBeFocused()

    // Act
    const nextAction = details.getByRole('textbox', { name: 'Next action' })
    await nextAction.click()
    await page.keyboard.type('Write the docs')

    // Assert
    await expect(nextAction).toHaveValue('Write the docs')
  })

  // Value: protects=a press on a toast closes no dialog, and one on the dimmed page beside it still does; fails_when=the guard lets both through, or neither; why_new=the tests above press a button, which has a job of its own; seam=none; no_claim=none
  test('a press on the text of a toast leaves Board Settings open, a press beside it closes them', async ({
    page,
  }) => {
    // Arrange
    await resetBoardSettings()
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await openBoardSettings(page)
    const dialog = page.getByRole('dialog', { name: 'Board Settings' })
    await dialog.getByTestId('toggle-show-subtitle').click()
    const toast = toastWith(page, 'Subtitle is now hidden')

    // Act
    await toast.click()

    // Assert
    await expect(toast).toBeVisible()
    await expect(dialog).toBeVisible()

    // Act + Assert: far from the dialog and from the toast
    await page.mouse.click(20, 20)
    await expect(dialog).toHaveCount(0)
    await resetBoardSettings()
  })

  // Value: protects=a link that was deleted by mistake comes back with its address, and the note is still open; fails_when=the toast over the note dialog cannot be pressed, or a press on it closes the dialog and the link with it; why_new=LinkManager.test.tsx has no toast on a page and no layer over it; seam=none; no_claim=what Save stores
  test('"Undo" of a deleted link puts it back while the note dialog stays open', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByRole('button', { name: 'Open note' })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Project Note' })
    await dialog.getByTestId('add-url-button').click()
    await dialog
      .getByTestId('url-input-0')
      .pressSequentially('https://example.com/docs')
    await page.keyboard.press('Enter')
    const link = dialog.getByTestId('url-link-0')
    await expect(link).toHaveAttribute('href', 'https://example.com/docs')
    await dialog.getByTestId('url-delete-0').click()
    await expect(link).toHaveCount(0)

    // Act
    await toastWith(page, 'Link deleted')
      .getByRole('button', { name: 'Undo' })
      .click()

    // Assert
    await expect(link).toHaveAttribute('href', 'https://example.com/docs')
    await expect(dialog).toBeVisible()
  })

  test.describe('with a finger on a phone', () => {
    test.use({ hasTouch: true, viewport: { width: 375, height: 667 } })

    // Value: protects=a toast that was swiped away is forgotten: Enter in a field saves it and does not close the dialog; fails_when=Radix, which waits for a click after a touch, takes the click that Enter makes for the one of the toast; why_new=a swipe sends no click; seam=the finger is sent through the DevTools protocol; no_claim=none
    test('Enter in the board name saves it after a toast was swiped away', async ({
      page,
    }) => {
      // Arrange
      await resetBoardSettings()
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      await openBoardSettings(page)
      const dialog = page.getByRole('dialog', { name: 'Board Settings' })
      // Sonner takes no swipe while text is selected. The name is selected a
      // moment after the dialog has opened, when the menu that led to it gives
      // the focus back, so a name typed before that would be selected as well
      const name = dialog.getByPlaceholder('Board name')
      await expect
        .poll(async () => page.evaluate(() => getSelection()?.toString()))
        .toBe('Test Board')
      await name.fill('Swiped')
      await dialog.getByTestId('toggle-show-subtitle').click()
      const toast = toastWith(page, 'Subtitle is now hidden')
      await expect(toast).toBeVisible()
      // It slides in, and a swipe starts where it is
      await toast.evaluate(async (element) =>
        Promise.all(
          element.getAnimations().map(async (animation) => animation.finished),
        ),
      )
      const box = (await toast.boundingBox())!
      const y = box.y + box.height / 2
      const client = await page.context().newCDPSession(page)

      // Act: to the right, off the screen
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: box.x + 60, y }],
      })
      for (const x of [90, 140, 200, 280]) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: box.x + x, y }],
        })
        // A finger takes several frames. Sonner learns the direction from the
        // first move and counts those after the next render only
        await page.evaluate(
          async () =>
            new Promise((resolve) => {
              requestAnimationFrame(resolve)
            }),
        )
      }
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      })
      await expect(toast).toHaveCount(0)
      await name.press('Enter')

      // Assert
      await expect(toastWith(page, 'Board renamed')).toBeVisible()
      await expect(dialog).toBeVisible()
      await createServiceRoleSupabaseClient()
        .from('board')
        .update({ name: 'Test Board' })
        .eq('id', BOARD_IDS.testBoard)
      await resetBoardSettings()
    })

    // Value: protects=a tap on "Undo" works where the details cover the whole screen; fails_when=Radix, which waits for the click after a touch, closes the details; why_new=a finger goes another way than the mouse; seam=none; no_claim=none
    test('"Undo" can be tapped and the details stay open', async ({ page }) => {
      // Arrange
      const { details, toast } = await chooseStageInDetails(page)

      // Act
      await toast.getByRole('button', { name: 'Undo' }).tap()

      // Assert
      await expectUndone(page, details)
    })
  })

  test.describe('a save of the v1 plan dialog without an answer', () => {
    test.beforeEach(resetRepoCards)
    test.afterAll(resetRepoCards)

    // Value: protects=who saved a plan and got no answer finds "Reload page" under the next key press, with the text still there; fails_when=the message is a toast behind the dialog again; why_new=no test waited for the time limit of this dialog in a browser; seam=the clock is moved on, and the request is held; no_claim=what the reload shows
    test('says so in the dialog, and Enter reloads the page', async ({
      page,
    }) => {
      // Arrange: a save that is never answered
      await page.clock.install()
      await page.goto(`/board/${BOARD_IDS.testBoard}`)
      await page
        .getByTestId(`repo-card-${CARD_IDS.card5}`)
        .getByRole('button', { name: 'Add v1 Plan' })
        .click()
      const dialog = page.getByRole('dialog', { name: 'Add v1 Plan' })
      await dialog
        .getByRole('textbox', { name: 'v1 definition' })
        .fill('A user can sign in.')
      await dialog
        .getByRole('textbox', { name: 'Step 1' })
        .fill('README.md exists')
      // Of the context: the service worker of MSW sends the request again, and
      // page.route does not see that one
      await page.context().route('**/board/**', async (route) => {
        if (route.request().headers()['next-action']) return
        await route.fallback()
      })
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(
        dialog.getByRole('button', { name: 'Saving…' }),
      ).toBeDisabled()

      // Act
      await page.clock.runFor(15_000)

      // Assert
      await expect(dialog.getByRole('alert')).toHaveText(
        'Could not confirm that the v1 plan was saved. Reload the page to see what was saved. Copy your text first: a reload clears it.',
      )
      await expect(
        dialog.getByRole('button', { name: 'Reload page' }),
      ).toBeFocused()
      await expect(
        dialog.getByRole('textbox', { name: 'v1 definition' }),
      ).toHaveValue('A user can sign in.')
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)

      // Act + Assert
      const reload = page.waitForRequest((request) =>
        request.isNavigationRequest(),
      )
      await page.keyboard.press('Enter')
      await reload
    })
  })
})
