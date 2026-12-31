/**
 * Onboarding E2E Tests (Issues #464 to #469)
 *
 * A dot beside the title of five pages plays an onboarding: the page with mock
 * data, and a few steps that point at its parts. Only a browser lays it out,
 * moves the focus and lets a list of options lie over a dimmed page.
 *
 * What each step says is held by the stories of `OnboardingRun`, the numbers of
 * the mock data by `mock-data.test.ts`.
 *
 * @see src/components/Onboarding/OnboardingHost.tsx
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  OTHER_USER,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
  querySingle,
  resetUserSettings,
} from '../helpers/db-query'
import {
  useGitHubScenario,
  useSpentTokenRefresh,
} from '../helpers/github-scenario'

const beaconOf = (page: Page): Locator =>
  page.getByRole('button', { name: 'Play onboarding' })
const popoverOf = (page: Page): Locator => page.locator('.driver-popover')
/** The details panel. The popover is a dialog too. */
const panelOf = (page: Page): Locator =>
  page.locator('[role="dialog"]:not(.driver-popover)')
/** The row or card of `weather-widget`, by the id of the mock data. */
const weatherWidget = (page: Page): Locator =>
  page.locator('[data-repository-id="-4"]')

/** Waits until a step is on the screen, with the focus on its popover. */
async function expectStep(page: Page, title: string): Promise<void> {
  const popover = popoverOf(page)
  await expect(popover.getByText(title, { exact: true })).toBeVisible()
  await expect
    .poll(async () =>
      popover.evaluate((element) => element.contains(document.activeElement)),
    )
    .toBe(true)
}

/** Opens a page and presses the beacon. */
async function play(page: Page, address: string, title: string): Promise<void> {
  await page.goto(address)
  await beaconOf(page).click()
  await expectStep(page, title)
}

const press = async (page: Page, name: string): Promise<void> =>
  popoverOf(page).getByRole('button', { name }).click()

/** Goes on with `Next` to the step with this title. */
async function goOnTo(page: Page, ...titles: string[]): Promise<void> {
  for (const title of titles) {
    await press(page, 'Next')
    await expectStep(page, title)
  }
}

/** Where to press what a step only points at: Playwright waits until it can. */
async function centerOf(locator: Locator): Promise<[number, number]> {
  const box = (await locator.boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2]
}

/** Whether the browser has loaded a script of driver.js. */
const hasDriverCode = async (page: Page): Promise<boolean> =>
  page.evaluate(async () => {
    const scripts = performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => new URL(name).pathname.endsWith('.js'))
    const texts = await Promise.all(
      scripts.map(async (name) => (await fetch(name)).text()),
    )
    return texts.some((text) => text.includes('driver-popover-progress-text'))
  })

/**
 * Collects the requests that ask GitBox for something, without the files of the
 * app, once the page of the user has loaded what its links lead to.
 */
async function recordRequestsFromRest(page: Page): Promise<string[]> {
  const requests: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (request.url().startsWith('data:')) return
    if (pathname.startsWith('/_next/static/')) return
    requests.push(`${request.method()} ${pathname}`)
  })
  await expect(beaconOf(page)).toBeVisible()
  // A second without a request: on a busy machine the links are half a second
  // behind the page
  let countBefore = -1
  let quietRounds = 0
  await expect
    .poll(
      () => {
        quietRounds = countBefore === requests.length ? quietRounds + 1 : 0
        countBefore = requests.length
        return quietRounds
      },
      { intervals: [500], timeout: 10_000 },
    )
    .toBe(2)
  requests.length = 0
  return requests
}

test.describe('Onboarding', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetUserSettings)
  test.afterAll(resetUserSettings)

  // Value: protects=a new and an existing user is offered the onboarding on five pages, and nothing starts by itself; fails_when=a header forgets the beacon, another page has one, or a page plays without a press; why_new=new; seam=the fixture user stands in for the real account; no_claim=the message without a GitHub sign-in, see below
  test('five pages have the beacon beside their title, and no other page', async ({
    page,
  }) => {
    for (const [address, title] of [
      ['/inbox', 'Repository Inbox'],
      ['/focus', 'Focus Board'],
      ['/cockpit', 'Project Cockpit'],
      ['/vigil', 'Vigil'],
      ['/boards', 'My Boards'],
    ] as const) {
      await page.goto(address)
      const heading = page.getByRole('heading', { level: 1, name: /./ })
      await expect(beaconOf(page), address).toBeVisible()
      await expect(heading).toContainText(title)
      const [titleBox, beaconBox] = await Promise.all([
        heading.boundingBox(),
        beaconOf(page).boundingBox(),
      ])
      expect(beaconBox!.x, address).toBeGreaterThan(titleBox!.x)
      expect(
        Math.abs(
          beaconBox!.y +
            beaconBox!.height / 2 -
            (titleBox!.y + titleBox!.height / 2),
        ),
        address,
      ).toBeLessThan(2)
      await expect(popoverOf(page)).toHaveCount(0)
    }
    for (const address of [
      '/boards/favorites',
      '/boards/new',
      '/settings',
      '/account',
      `/board/${BOARD_IDS.testBoard}`,
    ]) {
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(beaconOf(page), address).toHaveCount(0)
    }
  })

  // Value: protects=mock data never reaches the server, and the user finds the page as they left it; fails_when=a part of the page calls its Server Action, a link is loaded ahead, the address changes, or the view, the search or the selection is lost; why_new=new; seam=GitHub is a mock; no_claim=parts no step points at
  test('sends nothing while it plays, and leaves the page and its address as they were', async ({
    page,
  }) => {
    // Arrange: a view, a search and a selection
    await page.goto('/inbox?view=all')
    await page.getByRole('searchbox').fill('testuser')
    await expect(page).toHaveURL(/q=testuser/)
    const selection = page.getByRole('checkbox', {
      name: 'Select testuser/private-project',
    })
    await selection.check()
    const address = page.url()
    const requests = await recordRequestsFromRest(page)

    // Act: up to the last but one step, with a stage on the way
    await beaconOf(page).click()
    await expectStep(page, 'Every repository in one list')
    await expect(page.getByText('3 of 8 out of Inbox')).toBeVisible()
    await goOnTo(page, 'Give one a stage')
    const stage = page.getByRole('combobox', {
      name: 'Stage of your-name/weather-widget',
    })
    // The stage it has already: nothing is done, and the step stays
    await stage.click()
    await page.getByRole('option', { name: 'Inbox' }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(popoverOf(page)).toContainText('Give one a stage')
    await stage.click()
    await page.getByRole('option', { name: 'Active' }).click()
    await expectStep(page, 'See how much is left')
    await expect(page.getByText('4 of 8 out of Inbox')).toBeVisible()
    await expect(weatherWidget(page)).toHaveCount(0)
    await goOnTo(page, 'Look at a part of them')
    expect(page.url()).toBe(address)
    await page.keyboard.press('Escape')

    // Assert
    await expect(popoverOf(page)).toHaveCount(0)
    await expect(beaconOf(page)).toBeFocused()
    await expect(page.getByRole('searchbox')).toHaveValue('testuser')
    await expect(selection).toBeChecked()
    expect(page.url()).toBe(address)
    expect(requests).toEqual([])
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
    expect(
      await querySingle('user_settings', { user_id: TEST_USER_ID }),
    ).toMatchObject({ show_onboarding_inbox: true })
  })

  // Value: protects=an onboarding that was finished is gone for the account, and Settings brings that one back; fails_when=it is kept in the browser only, the beacon waits for a reload, or a switch brings another one back; why_new=new; seam=as above; no_claim=two tabs that finish at the same moment
  test('after the last step the beacon is gone for good, and a switch in Settings brings it back', async ({
    page,
  }) => {
    // Act
    await play(page, '/inbox', 'Every repository in one list')
    await goOnTo(
      page,
      'Give one a stage',
      'See how much is left',
      'Look at a part of them',
      'Move many at once',
    )
    await press(page, 'Done')

    // Assert: at once, and in the account
    await expect(beaconOf(page)).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await expect
      .poll(async () => querySingle('user_settings', { user_id: TEST_USER_ID }))
      .toMatchObject({
        show_onboarding_inbox: false,
        show_onboarding_focus: true,
      })
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(beaconOf(page)).toHaveCount(0)

    // Act: in the settings
    await page.goto('/settings')
    const theSwitch = page.getByRole('switch', {
      name: 'Onboarding of Repository Inbox',
    })
    await expect(theSwitch).not.toBeChecked()
    await expect(
      page.getByRole('switch', { name: 'Onboarding of Focus Board' }),
    ).toBeChecked()
    await theSwitch.click()
    await expect(theSwitch).toBeChecked()

    // Assert: without a reload
    await page
      .getByRole('complementary')
      .getByRole('link', { name: 'Repository Inbox' })
      .click()
    await expect(beaconOf(page)).toBeVisible()
  })

  // Value: protects=`Again` begins with the mock data as it was, as often as the user likes; fails_when=the stage of the run before is still there, or a second run finds no list; why_new=new; seam=as above; no_claim=none beyond protects
  test('Again starts over three times with the repository that was given a stage', async ({
    page,
  }) => {
    await play(page, '/inbox', 'Every repository in one list')
    for (let round = 0; round < 3; round += 1) {
      await expect(page.getByText('3 of 8 out of Inbox')).toBeVisible()
      await goOnTo(page, 'Give one a stage')
      await page
        .getByRole('combobox', { name: 'Stage of your-name/weather-widget' })
        .click()
      await page.getByRole('option', { name: 'Someday' }).click()
      await expectStep(page, 'See how much is left')
      await goOnTo(page, 'Look at a part of them', 'Move many at once')
      await press(page, 'Again')
      await expectStep(page, 'Every repository in one list')
    }
    await expect(weatherWidget(page)).toBeVisible()
  })

  // Value: protects=who uses the keyboard can do all of it: Escape closes an open list first, the choice moves on, and the shortcuts of the page and ⌘K stay quiet; fails_when=Escape ends the onboarding from inside the list, a key reaches the page, or the focus is lost with the row; why_new=new; seam=as above; no_claim=what a screen reader says
  test('works with the keyboard alone, and no shortcut of the page answers', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/inbox')
    await beaconOf(page).focus()
    await page.keyboard.press('Enter')
    await expectStep(page, 'Every repository in one list')

    // Act and assert: keys of the page and of the app
    for (const key of ['/', 'g', 'b', 'n', '?', 'ControlOrMeta+k']) {
      await page.keyboard.press(key)
    }
    await expectStep(page, 'Every repository in one list')
    await expect(page.locator('[data-overlay]')).toHaveCount(1)
    await expect(page).toHaveURL('/inbox')

    // Act: into the list, out of it, and into it again
    await page.keyboard.press('Enter')
    await expectStep(page, 'Give one a stage')
    const stage = page.getByRole('combobox', {
      name: 'Stage of your-name/weather-widget',
    })
    // Once the step has arrived there: the popover comes a moment before
    await expect(async () => {
      await page.keyboard.press('Tab')
      await expect(stage).toBeFocused({ timeout: 100 })
    }).toPass()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'Inbox' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(popoverOf(page)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'Inbox' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'Active' })).toBeFocused()
    await page.keyboard.press('Enter')

    // Assert
    await expectStep(page, 'See how much is left')
    await expect(page.getByText('4 of 8 out of Inbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(beaconOf(page)).toBeFocused()
  })

  // Value: protects=Back leaves the page as it does without an onboarding, and takes everything off the screen; fails_when=the dimmed page or a popover stays over the page before; why_new=new; seam=as above; no_claim=none beyond protects
  test('Back ends it', async ({ page }) => {
    await page.goto('/settings')
    await page
      .getByRole('complementary')
      .getByRole('link', { name: 'Repository Inbox' })
      .click()
    await beaconOf(page).click()
    await expectStep(page, 'Every repository in one list')

    await page.goBack()

    await expect(
      page.getByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeVisible()
    await expect(popoverOf(page)).toHaveCount(0)
    await expect(page.locator('.driver-overlay')).toHaveCount(0)
    await page.getByRole('switch', { name: 'Onboarding of Vigil' }).click()
    await expect(
      page.getByRole('switch', { name: 'Onboarding of Vigil' }),
    ).not.toBeChecked()
  })

  // Value: protects=who leaves from the last step has finished, whichever way they leave; fails_when=only Done, the close button and Escape save it; why_new=seen on 2026-12-30: Back brought the beacon again; seam=as above; no_claim=none beyond protects
  test('Back on the last step counts as finished', async ({ page }) => {
    await page.goto('/settings')
    await page
      .getByRole('complementary')
      .getByRole('link', { name: 'Project Cockpit' })
      .click()
    await beaconOf(page).click()
    await expectStep(page, 'What a repository needs')
    await goOnTo(
      page,
      'Open what is behind it',
      'Open the details',
      'Its services in groups',
    )

    await page.goBack()

    await expect(
      page.getByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeVisible()
    await expect(
      page.getByRole('switch', { name: 'Onboarding of Project Cockpit' }),
    ).not.toBeChecked()
    await expect(panelOf(page)).toHaveCount(0)
    await page.goForward()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Project Cockpit' }),
    ).toBeVisible()
    await expect(beaconOf(page)).toHaveCount(0)
  })

  // Value: protects=`Start` does in the onboarding what it does on the page, once for a double-click, and a control that is only shown does nothing; fails_when=two cards move, two steps go by, or a press on Polish moves the card; why_new=new; seam=as above; no_claim=dragging, which no step asks for
  test('Focus Board: Start moves one card, and Polish is only shown', async ({
    page,
  }) => {
    // Arrange
    await play(page, '/focus', 'What to work on now')
    await goOnTo(page, 'Keep Now short', 'Start one')
    const now = page.getByRole('region', { name: 'Now' })
    const later = page.getByRole('region', { name: 'Later' })
    await expect(now.getByRole('listitem')).toHaveCount(1)

    // Act
    await page
      .getByRole('button', { name: 'Start your-name/weather-widget' })
      .dblclick()

    // Assert
    await expectStep(page, 'Or move it yourself')
    await expect(now.getByRole('listitem')).toHaveCount(2)
    await expect(now).toContainText('2 / 5')
    await expect(later.getByRole('listitem')).toHaveCount(1)

    // Act and assert: this step only points at the handle
    const handle = await page
      .getByRole('button', { name: 'Move your-name/photo-sorter' })
      .boundingBox()
    await page.mouse.move(handle!.x + 5, handle!.y + 5)
    await page.mouse.down()
    await page.mouse.move(handle!.x - 300, handle!.y + 5, { steps: 8 })
    await page.mouse.up()
    await expect(later.getByRole('listitem')).toHaveCount(1)
    await expect(popoverOf(page)).toContainText('Or move it yourself')

    // Act and assert: the last step only points at the button
    await goOnTo(page, 'Finish it')
    const polish = await page
      .getByRole('button', { name: 'Polish your-name/recipe-app' })
      .boundingBox()
    await page.mouse.click(polish!.x + 10, polish!.y + 10)
    await expectStep(page, 'Finish it')
    await expect(
      now.getByRole('button', { name: 'Polish your-name/recipe-app' }),
    ).toBeVisible()
  })

  // Value: protects=a tour that enters a dialog also leaves it, whichever way the user goes; fails_when=the panel stays open behind another step or after the end, or Escape closes the panel alone; why_new=new; seam=as above; no_claim=editing a note
  test('Project Cockpit: the panel opens and closes with the steps', async ({
    page,
  }) => {
    // Arrange
    await play(page, '/cockpit', 'What a repository needs')
    await goOnTo(page, 'Open what is behind it')
    const github = await page
      .getByRole('link', { name: 'GitHub of your-name/recipe-app' })
      .boundingBox()
    await page.mouse.click(github!.x + 5, github!.y + 5)
    await goOnTo(page, 'Open the details')
    expect(page.context().pages()).toHaveLength(1)
    const noteAndLinks = page.getByRole('button', {
      name: 'Note & links (3) of your-name/recipe-app',
    })

    // Act and assert: in, back out, in with Next
    await noteAndLinks.click()
    await expectStep(page, 'Its services in groups')
    await expect(panelOf(page)).toContainText('supabase.com')
    await press(page, 'Previous')
    await expectStep(page, 'Open the details')
    await expect(panelOf(page)).toHaveCount(0)
    await goOnTo(page, 'Its services in groups')
    await expect(panelOf(page)).toBeVisible()

    // Act and assert: Next, and Previous before the panel is there. Once at
    // the same moment, once right after Next has pressed the button
    for (const isButtonPressed of [false, true]) {
      await press(page, 'Previous')
      await expectStep(page, 'Open the details')
      await popoverOf(page).evaluate(async (popover, isPressed) => {
        const find = (name: string): HTMLElement =>
          popover.querySelector(`.driver-popover-${name}-btn`)!
        const previous = find('prev')
        find('next').click()
        // No timer runs between promises
        for (let turn = 0; isPressed && turn < 10; turn += 1) await null
        previous.click()
      }, isButtonPressed)
      await expectStep(page, 'Open what is behind it')
      await expect(panelOf(page)).toHaveCount(0)
      // The first press does not come back later
      await page.waitForTimeout(500)
      await expectStep(page, 'Open what is behind it')
      await goOnTo(page, 'Open the details', 'Its services in groups')
    }

    // Act and assert: a press on the text of the popover closes nothing
    await popoverOf(page).getByText('Its services in groups').click()
    await expect(panelOf(page)).toBeVisible()

    // Act and assert: over again, and out from inside the panel
    await press(page, 'Again')
    await expectStep(page, 'What a repository needs')
    await expect(panelOf(page)).toHaveCount(0)
    await goOnTo(
      page,
      'Open what is behind it',
      'Open the details',
      'Its services in groups',
    )
    await page.keyboard.press('Escape')
    await expect(panelOf(page)).toHaveCount(0)
    await expect(popoverOf(page)).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  })

  // Value: protects=who has asked for less motion gets the same steps, each with the focus on its popover: nothing slides then, and the panel takes the focus after the popover is drawn; fails_when=the focus stays on a control in the panel, which cannot be pressed; why_new=seen on 2026-12-30 with the panel opened by Next; seam=as above; no_claim=none beyond protects
  test('Project Cockpit: the focus is on the popover without motion too', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await play(page, '/cockpit', 'What a repository needs')
    await goOnTo(page, 'Open what is behind it', 'Open the details')
    for (let round = 0; round < 3; round += 1) {
      await goOnTo(page, 'Its services in groups')
      // Not taken back a moment later
      await page.waitForTimeout(300)
      await expectStep(page, 'Its services in groups')
      await press(page, 'Previous')
      await expectStep(page, 'Open the details')
    }
  })

  // Value: protects=the row opens the panel that names both lanes, the panel is gone for the last step, and the quiet list opens and closes there without an end; fails_when=the page stays dimmed by the panel, or a press on the list ends the onboarding; why_new=new; seam=as above; no_claim=what GitHub answers
  test('Vigil: a row opens every reason, and the quiet list can be tried', async ({
    page,
  }) => {
    // Act and assert
    await play(page, '/vigil', 'What needs you')
    await expect(page.getByText('5 need attention · 3 quiet')).toBeVisible()
    await goOnTo(page, 'The last 13 weeks', 'See every reason')
    await weatherWidget(page).click()
    await expectStep(page, 'More than one reason')
    await expect(panelOf(page)).toContainText('Build red')
    await expect(panelOf(page)).toContainText("Looks maintained — isn't")

    // Act and assert: the keys of Vigil are quiet meanwhile
    await goOnTo(page, 'What you can leave')
    await expect(panelOf(page)).toHaveCount(0)
    await page.keyboard.press('e')
    const quiet = page.getByRole('button', { name: /3 quiet/ })
    await expect(quiet).toHaveAttribute('aria-expanded', 'false')
    await quiet.click()
    await expect(page.getByText('old-blog')).toBeVisible()
    await quiet.click()
    await expect(page.getByText('old-blog')).toHaveCount(0)
    await quiet.click()
    await press(page, 'Again')
    await expectStep(page, 'What needs you')
    await expect(page.getByText('old-blog')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(popoverOf(page)).toHaveCount(0)
  })

  // Value: protects=mock boards never reach the account, and the user has their own boards back; fails_when=the star writes to the database, or a mock board stays; why_new=new; seam=as above; no_claim=adding repositories to a board
  test('Boards: the star is filled, and the boards of the user are as before', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/boards')
    const requests = await recordRequestsFromRest(page)

    // Act
    await beaconOf(page).click()
    await expectStep(page, 'A board holds repositories')
    await page.mouse.click(
      ...(await centerOf(page.getByText('Side projects', { exact: true }))),
    )
    await expectStep(page, 'A board holds repositories')
    await goOnTo(page, 'Keep it at hand')
    await page
      .getByRole('button', { name: 'Add Side projects to favorites' })
      .click()

    // Assert
    await expectStep(page, 'Put them in order')
    await expect(
      page.getByRole('button', { name: 'Remove Side projects from favorites' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(
      page.getByTestId(`board-card-${BOARD_IDS.testBoard}`),
    ).toBeVisible()
    await expect(page.getByText('Side projects')).toHaveCount(0)
    expect(requests).toEqual([])
  })

  // Value: protects=without the page Favorites no step points at a star that is not there; fails_when=the step waits for it, or the number of steps is wrong; why_new=new; seam=as above; no_claim=none beyond protects
  test('Boards: there are four steps when Favorites is turned off', async ({
    page,
  }) => {
    await createServiceRoleSupabaseClient()
      .from('user_settings')
      .update({ show_favorites: false })
      .eq('user_id', TEST_USER_ID)
      .throwOnError()

    await play(page, '/boards', 'A board holds repositories')
    await expect(popoverOf(page)).toContainText('1 of 4')
    await goOnTo(page, 'Put them in order')
  })

  // Value: protects=who has no GitHub sign-in any more can still see what the page is for; fails_when=the beacon stands in the list only, or the mock page asks GitHub; why_new=new; seam=GitHub is a mock that refuses the token; no_claim=none beyond protects
  test('plays without a GitHub sign-in', async ({ page }) => {
    await useGitHubScenario(page, 'token-rejected')
    await useSpentTokenRefresh(page)
    await page.goto('/vigil')
    await expect(page.getByText(/no access to your GitHub/)).toBeVisible()

    await beaconOf(page).click()
    await expectStep(page, 'What needs you')
    await page.keyboard.press('Escape')

    await expect(page.getByText(/no access to your GitHub/)).toBeVisible()
  })

  // Value: protects=who has no board yet can see what one is for; fails_when=the beacon or the mock boards need a board of the user; why_new=new; seam=the boards belong to another user meanwhile; no_claim=the first sign-in, which makes a board
  test('Boards: plays for a user without a board', async ({ page }) => {
    // Arrange
    const boards = createServiceRoleSupabaseClient().from('board')
    await boards
      .update({ user_id: OTHER_USER.id })
      .eq('user_id', TEST_USER_ID)
      .throwOnError()
    try {
      // Act and assert
      await play(page, '/boards', 'A board holds repositories')
      for (const name of ['Side projects', 'Learning', 'Finished']) {
        await expect(page.getByText(name, { exact: true })).toBeVisible()
      }
      await page.keyboard.press('Escape')
      await expect(page.getByText('Side projects')).toHaveCount(0)
      await expect(beaconOf(page)).toBeFocused()
    } finally {
      await createServiceRoleSupabaseClient()
        .from('board')
        .update({ user_id: TEST_USER_ID })
        .in('id', Object.values(BOARD_IDS))
        .throwOnError()
    }
  })

  // Value: protects=a page that nobody plays costs nothing; fails_when=driver.js, the steps or the mock data get into the code of the page; why_new=new; seam=none; no_claim=how large it is
  test('loads the code of an onboarding with the press', async ({ page }) => {
    await page.goto('/vigil')
    await expect(page.getByText(/need attention · /)).toBeVisible()
    expect(await hasDriverCode(page)).toBe(false)

    await beaconOf(page).click()
    await expectStep(page, 'What needs you')
    expect(await hasDriverCode(page)).toBe(true)
  })

  // Value: protects=a page that is turned off offers nothing; fails_when=the beacon stands beside the message; why_new=new; seam=as above; no_claim=none beyond protects
  test('a page that is turned off has no beacon', async ({ page }) => {
    await createServiceRoleSupabaseClient()
      .from('user_settings')
      .update({ show_focus: false })
      .eq('user_id', TEST_USER_ID)
      .throwOnError()

    await page.goto('/focus')
    await expect(page.getByText(/is turned off/)).toBeVisible()
    await expect(beaconOf(page)).toHaveCount(0)
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 667 }, hasTouch: true })

    // Value: protects=on a phone every popover is inside the screen, with its buttons, and a finger can do the hands-on step in a list that lies free; fails_when=a popover hangs over an edge, or the list of stages lies under the dimmed page or the popover; why_new=new; seam=a narrow window with touch stands in for a phone; no_claim=iOS Safari
    test('every step fits, and a finger can choose a stage', async ({
      page,
    }) => {
      const expectInside = async (): Promise<void> => {
        const box = await popoverOf(page).boundingBox()
        expect(box!.x).toBeGreaterThanOrEqual(0)
        expect(box!.y).toBeGreaterThanOrEqual(0)
        expect(box!.x + box!.width).toBeLessThanOrEqual(375)
        expect(box!.y + box!.height).toBeLessThanOrEqual(667)
      }

      // Act and assert: with a finger on Repository Inbox
      await play(page, '/inbox', 'Every repository in one list')
      await expectInside()
      await goOnTo(page, 'Give one a stage')
      await expectInside()
      await page
        .getByRole('combobox', { name: 'Stage of your-name/weather-widget' })
        .tap()
      // The text that says what to choose is not under the list
      const options = await page
        .locator('[data-radix-popper-content-wrapper]')
        .boundingBox()
      const popoverBox = await popoverOf(page).boundingBox()
      expect(popoverBox!.y + popoverBox!.height).toBeLessThanOrEqual(options!.y)
      await page.getByRole('option', { name: 'Active' }).tap()
      await expectStep(page, 'See how much is left')
      await expect(page.getByText('4 of 8 out of Inbox')).toBeVisible()
      await expectInside()

      // Act and assert: the panel covers the page on Project Cockpit
      await play(page, '/cockpit', 'What a repository needs')
      await expectInside()
      await goOnTo(page, 'Open what is behind it', 'Open the details')
      await expectInside()
      await page
        .getByRole('button', {
          name: 'Note & links (3) of your-name/recipe-app',
        })
        .tap()
      await expectStep(page, 'Its services in groups')
      await expectInside()
      await popoverOf(page).getByRole('button', { name: 'Previous' }).tap()
      await expectStep(page, 'Open the details')
      await expect(panelOf(page)).toHaveCount(0)
    })

    // Value: protects=who only presses `Next` reaches the end on a phone, sees each popover whole, and changes nothing; fails_when=a popover hangs over an edge, a step waits for the thing the user did not do, or a page asks the server; why_new=new; seam=as above; no_claim=iOS Safari
    for (const address of ['/inbox', '/focus', '/cockpit', '/vigil', '/boards'])
      test(`${address}: Next leads to the end, inside the screen`, async ({
        page,
      }) => {
        // Arrange
        await page.goto(address)
        const requests = await recordRequestsFromRest(page)

        // Act and assert
        await beaconOf(page).tap()
        const progress = popoverOf(page).locator(
          '.driver-popover-progress-text',
        )
        const stepCount = address === '/cockpit' ? 4 : 5
        for (let step = 1; step <= stepCount; step += 1) {
          await expect(progress).toHaveText(`${step} of ${stepCount}`)
          // Placed once it has moved there
          await expect
            .poll(async () => {
              const box = await popoverOf(page).boundingBox()
              return (
                box !== null &&
                box.x >= 0 &&
                box.y >= 0 &&
                box.x + box.width <= 375 &&
                box.y + box.height <= 667
              )
            })
            .toBe(true)
          await popoverOf(page)
            .getByRole('button', { name: step < stepCount ? 'Next' : 'Done' })
            .tap()
        }

        // Assert: one save, that it is finished
        await expect(popoverOf(page)).toHaveCount(0)
        await expect(beaconOf(page)).toHaveCount(0)
        await expect.poll(() => requests).toEqual([`POST ${address}`])
      })

    // Value: protects=a title of the user that is one long word leaves the beacon in sight; fails_when=the title pushes it out of the page; why_new=the boards page is the one title a user writes; seam=as above; no_claim=none beyond protects
    test('a title of 50 letters without a space leaves the beacon in sight', async ({
      page,
    }) => {
      await createServiceRoleSupabaseClient()
        .from('user_settings')
        .update({ boards_page_title: 'W'.repeat(50) })
        .eq('user_id', TEST_USER_ID)
        .throwOnError()

      await page.goto('/boards')
      const box = await beaconOf(page).boundingBox()
      expect(box!.x + box!.width).toBeLessThanOrEqual(375)

      // A press on it does not edit the title
      await beaconOf(page).tap()
      await expectStep(page, 'A board holds repositories')
      await expect(page.getByTestId('boards-page-title-input')).toHaveCount(0)
    })
  })
})
