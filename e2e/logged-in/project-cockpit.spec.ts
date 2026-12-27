/**
 * Project Cockpit E2E Tests
 *
 * The page `/cockpit` in a browser: every card of every board once, the way to
 * it from a card, the services in their groups, a note that is edited here and
 * on the board, two dialogs over each other, the keyboard and a phone.
 *
 * The mock GitHub lists four repositories of the seeded board. It does not
 * know the fifth, `laststance/use-app-state`: that card stands for one whose
 * repository was deleted.
 *
 * @see src/tests/unit/components/Portfolio/ProjectCockpit.test.tsx
 */

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../fixtures/coverage'
import {
  BOARD_IDS,
  CARD_IDS,
  createServiceRoleSupabaseClient,
  resetRepoCards,
  TEST_USER_ID,
  WORK_PROJECTS_STATUS_IDS,
} from '../helpers/db-query'
import { useGitHubScenario } from '../helpers/github-scenario'

/** GitHub's id of `testuser/test-repo`, whose card is card 1. */
const TEST_REPO_ID = 1

/** Select all: Cmd on macOS, Ctrl on Linux (CI). */
const SELECT_ALL = process.platform === 'darwin' ? 'Meta+a' : 'Control+a'

const database = createServiceRoleSupabaseClient()

/** Runs a write of a test and says what the database refused. */
async function store(
  write: PromiseLike<{ error: { message: string } | null }>,
): Promise<void> {
  const { error } = await write
  if (error) throw new Error(`The test data was refused: ${error.message}`)
}

/** Gives `testuser/test-repo` a stage and a next action. */
async function decide(decision: {
  stage: string
  next_action?: string
}): Promise<void> {
  await store(
    database.from('repository_portfolio').upsert({
      user_id: TEST_USER_ID,
      github_repo_id: TEST_REPO_ID,
      ...decision,
    }),
  )
}

async function saveLinks(
  repoKey: string,
  links: { type: string; url: string }[],
): Promise<void> {
  await store(
    database
      .from('projectinfo')
      .update({ links })
      .eq('user_id', TEST_USER_ID)
      .eq('repo_key', repoKey),
  )
}

async function readNote(repoKey: string): Promise<string> {
  const { data } = await database
    .from('projectinfo')
    .select('note')
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', repoKey)
    .single()
  return data?.note ?? ''
}

/** The seed as it was: other specs count on its cards, notes and links. */
async function resetSeed(): Promise<void> {
  for (const table of ['repository_portfolio', 'user_link_presets']) {
    await store(database.from(table).delete().eq('user_id', TEST_USER_ID))
  }
  await resetRepoCards()
}

const cardNames = (page: Page): Locator =>
  page
    .getByRole('list', { name: 'Repositories' })
    .getByRole('heading', { level: 2 })

const detailsOf = (page: Page, repository: string): Locator =>
  page.getByRole('dialog', { name: repository, exact: true })

const noteDialog = (page: Page): Locator => page.getByTestId('note-modal')

/** Replaces the text of the open note dialog and saves it. */
async function typeNoteAndPressSave(page: Page, text: string): Promise<void> {
  const editor = noteDialog(page).locator('[data-slate-editor="true"]')
  await editor.click()
  await page.keyboard.press(SELECT_ALL)
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text)
  await expect(editor).toHaveText(text)
  await noteDialog(page).getByTestId('save-button').click()
}

/** Replaces the text of the open note and saves it. */
async function saveNoteText(page: Page, text: string): Promise<void> {
  await typeNoteAndPressSave(page, text)
  await expect(noteDialog(page)).toBeHidden()
}

test.describe('Project Cockpit', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })
  test.beforeEach(resetSeed)
  test.afterAll(resetSeed)

  test('the sidebar leads to a page with every card of every board, once', async ({
    page,
  }) => {
    // Arrange: a card on the second board, with a repository of somebody else
    await store(
      database.from('repocard').insert({
        board_id: BOARD_IDS.workProjects,
        status_id: WORK_PROJECTS_STATUS_IDS.backlog,
        repo_owner: 'octocat',
        repo_name: 'hello-world',
        github_repo_id: 6,
      }),
    )
    await page.goto('/boards')

    // Act
    await page.getByRole('link', { name: 'Project Cockpit' }).click()

    // Assert
    await expect(page).toHaveURL('/cockpit')
    await expect(page).toHaveTitle('Project Cockpit | GitBox')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Project Cockpit' }),
    ).toBeVisible()
    // Nothing is active, so the page opened on all cards
    await expect(
      page.getByRole('button', { name: 'All cards 6' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(cardNames(page)).toHaveText([
      'laststance/nsx',
      'testuser/test-repo',
      'octocat/hello-world',
      'testuser/another-repo',
      'laststance/create-react-app-vite',
      'laststance/use-app-state',
    ])
    await expect(page.getByText('3 issues · 1 PR')).toBeVisible()
    await expect(
      page.getByText('GitHub does not return this repository.'),
    ).toHaveCount(1)
  })

  test('the menu of a card on a board opens the details of its repository, and the card itself says nothing of the page', async ({
    page,
  }) => {
    // Arrange
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    const card = page.getByTestId(`repo-card-${CARD_IDS.card1}`)
    await expect(card).toBeVisible()
    await expect(card).not.toContainText('Cockpit')

    // Act
    await card
      .getByRole('button', { name: 'Open menu for testuser/test-repo' })
      .click()
    await page
      .getByRole('menuitem', { name: 'Open in Project Cockpit' })
      .click()

    // Assert
    await expect(page).toHaveURL('/cockpit?repo=testuser%2Ftest-repo')
    await expect(detailsOf(page, 'testuser/test-repo')).toBeVisible()
    await expect(
      detailsOf(page, 'testuser/test-repo').getByText(
        'Important project notes here',
      ),
    ).toBeVisible()
  })

  test('opens on the active repositories, and one that is done leaves them and stays done', async ({
    page,
  }) => {
    // Arrange
    await decide({ stage: 'Active', next_action: 'Publish the guide' })
    await page.goto('/cockpit')
    await expect(cardNames(page)).toHaveText(['testuser/test-repo'])
    await expect(page.getByText('Publish the guide')).toBeVisible()

    // Act
    await page
      .getByRole('combobox', { name: 'Stage of testuser/test-repo' })
      .click()
    await page.getByRole('option', { name: 'Done' }).click()

    // Assert
    await expect(page.getByText(/^Nothing is active\./)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Active 0' })).toBeFocused()
    await expect(
      page.getByText('testuser/test-repo moved to Done'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Show all cards' }).click()
    await page.reload()
    await expect(
      page.getByRole('combobox', { name: 'Stage of testuser/test-repo' }),
    ).toHaveText('Done')
  })

  test('two edits of a note in one visit both land, and the board and this page show the same note', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit?repo=testuser/test-repo')
    const details = detailsOf(page, 'testuser/test-repo')
    const editNote = details.getByRole('button', { name: 'Edit Note & Links' })

    // Act: twice here
    await editNote.click()
    await saveNoteText(page, 'Renew the domain')
    await expect(details.getByText('Renew the domain')).toBeVisible()
    await expect
      .poll(async () => readNote('testuser/test-repo'))
      .toContain('Renew the domain')
    await editNote.click()
    await expect(noteDialog(page)).toContainText('Renew the domain')
    await saveNoteText(page, 'Renew it for two years')

    // Assert: here, after a reload, and in the dialog of the board
    await expect(details.getByText('Renew it for two years')).toBeVisible()
    await expect
      .poll(async () => readNote('testuser/test-repo'))
      .toContain('Renew it for two years')
    await page.reload()
    await expect(details.getByText('Renew it for two years')).toBeVisible()
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByRole('button', { name: 'Open note' })
      .click()
    await expect(noteDialog(page)).toContainText('Renew it for two years')

    // Act and assert: the other way around
    await saveNoteText(page, 'Written on the board')
    await expect(page.getByText('Project info saved')).toBeVisible()
    await page.goto('/cockpit?repo=testuser/test-repo')
    await expect(details.getByText('Written on the board')).toBeVisible()
  })

  test('a note that was edited on the board is here after Back', async ({
    page,
  }) => {
    // Arrange: the details lead to the card on its board
    await page.goto('/cockpit?repo=testuser/test-repo')
    const details = detailsOf(page, 'testuser/test-repo')
    await details.getByRole('link', { name: 'Test Board' }).click()
    await page
      .getByTestId(`repo-card-${CARD_IDS.card1}`)
      .getByRole('button', { name: 'Open note' })
      .click()
    await saveNoteText(page, 'Written on the board')
    await expect(page.getByText('Project info saved')).toBeVisible()

    // Act
    await page.goBack()

    // Assert
    await expect(details.getByText('Written on the board')).toBeVisible()
  })

  test('a note that cannot be saved is the old one again, and the typed text is still in the dialog', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit?repo=testuser/test-repo')
    const details = detailsOf(page, 'testuser/test-repo')
    const editNote = details.getByRole('button', { name: 'Edit Note & Links' })
    await editNote.click()
    await expect(noteDialog(page)).toBeVisible()
    // The worker of the mock GitHub sends the request, so the page's own
    // routes do not see it
    await page
      .context()
      .route('**/cockpit**', async (route) =>
        route.request().postData()?.includes('Lost on the way')
          ? route.abort('failed')
          : route.fallback(),
      )

    // Act
    await typeNoteAndPressSave(page, 'Lost on the way')

    // Assert
    await expect(noteDialog(page).getByTestId('note-problem')).toContainText(
      'Your text is still here: press Save to try again.',
    )
    await expect(noteDialog(page)).toContainText('Lost on the way')
    await expect(noteDialog(page).getByTestId('save-button')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(
      details.getByText('Important project notes here'),
    ).toBeVisible()
    await editNote.click()
    await expect(noteDialog(page)).toContainText('Lost on the way')
  })

  test('an editor that cannot be loaded leaves the page as it is, and says so', async ({
    page,
  }) => {
    // Arrange: the connection is gone once the page is there
    await page.goto('/cockpit?repo=testuser/test-repo')
    const details = detailsOf(page, 'testuser/test-repo')
    await expect(details).toBeVisible()
    await page.waitForLoadState('networkidle')
    await page
      .context()
      .route('**/_next/static/**', async (route) => route.abort())

    // Act
    await details.getByRole('button', { name: 'Edit Note & Links' }).click()

    // Assert
    await expect(page.getByText('Failed to load the note editor')).toBeVisible()
    await expect(details).toBeVisible()
  })

  test('each service stands in its group, and one of the user in Other with its label', async ({
    page,
  }) => {
    // Arrange
    await store(
      database.from('user_link_presets').insert({
        user_id: TEST_USER_ID,
        value: 'status-page',
        label: 'Status Page',
      }),
    )
    await saveLinks('testuser/test-repo', [
      { type: 'vercel', url: 'https://gitbox.vercel.app' },
      { type: 'supabase', url: 'https://supabase.com/dashboard' },
      { type: 'sentry', url: 'https://laststance.sentry.io' },
      { type: 'figma', url: 'https://www.figma.com/file/1' },
      { type: 'linear', url: 'https://linear.app/laststance' },
      { type: 'status-page', url: 'https://status.example.com' },
    ])

    // Act
    await page.goto('/cockpit?repo=testuser/test-repo')

    // Assert
    const details = detailsOf(page, 'testuser/test-repo')
    await expect(details.getByRole('term')).toHaveText([
      'Deployment',
      'Database',
      'Monitoring',
      'Design',
      'Product',
      'Other',
    ])
    await expect(details.getByRole('definition')).toHaveText([
      'Vercel · gitbox.vercel.app',
      'Supabase · supabase.com',
      'Sentry · laststance.sentry.io',
      'Figma · www.figma.com',
      'Linear · linear.app',
      'Status Page · status.example.com',
    ])
    await expect(
      details.getByRole('link', { name: 'Linear · linear.app' }),
    ).toHaveAttribute('href', 'https://linear.app/laststance')
  })

  test('Deploy opens the website when no link is a deployment, and one that is added here takes its place', async ({
    page,
  }) => {
    // Arrange: the mock GitHub gives a website for one of the two
    await page.goto('/cockpit')
    await expect(
      page.getByRole('link', { name: 'Deploy of testuser/test-repo' }),
    ).toHaveAttribute('href', 'https://test-repo.dev/')

    // Act
    await page
      .getByRole('button', { name: 'Add deploy of testuser/another-repo' })
      .click()
    await noteDialog(page).getByTestId('add-url-button').click()
    await noteDialog(page)
      .getByTestId('url-input-0')
      .fill('https://another-repo.vercel.app')
    // By keyboard, over Save URL, Delete and Cancel: leaving the row stores it
    for (let stop = 0; stop < 4; stop++) await page.keyboard.press('Tab')
    await expect(noteDialog(page).getByTestId('save-button')).toBeFocused()
    await page.keyboard.press('Enter')

    // Assert: the button is a link now, and the focus went to the next control
    await expect(
      page.getByRole('link', { name: 'Deploy of testuser/another-repo' }),
    ).toHaveAttribute('href', 'https://another-repo.vercel.app/')
    await expect(
      page.getByRole('button', {
        name: 'Note & links (1) of testuser/another-repo',
      }),
    ).toBeFocused()
    await expect(page.getByText('Project info saved')).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('link', { name: 'Deploy of testuser/another-repo' }),
    ).toHaveAttribute('href', 'https://another-repo.vercel.app/')
  })

  test('a repository on no board gets a message, and the link opens it in Repository Inbox', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit?repo=TestUser/Private-Project')
    await expect(
      page.getByText(/^TestUser\/Private-Project is on no board/),
    ).toBeVisible()
    await expect(cardNames(page)).toHaveCount(5)

    // Act
    await page
      .getByRole('link', { name: 'Open it in Repository Inbox' })
      .click()

    // Assert
    await expect(page).toHaveURL('/inbox?repo=TestUser%2FPrivate-Project')
    await expect(detailsOf(page, 'testuser/private-project')).toBeVisible()
  })

  test('works with the keyboard alone: the note over the details, and Escape closes one at a time', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit')
    const openDetails = page.getByRole('button', {
      name: 'Details of testuser/test-repo',
    })
    const noteAndLinks = page.getByRole('button', {
      name: 'Note & links (0) of testuser/test-repo',
    })
    await openDetails.focus()

    // Act and assert: Tab goes through the controls of the card
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('button', {
        name: 'Set next action of testuser/test-repo',
      }),
    ).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('combobox', { name: 'Stage of testuser/test-repo' }),
    ).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('checkbox', { name: 'Compare testuser/test-repo' }),
    ).toBeFocused()

    // Act and assert: "Note & links" opens the details at the note
    await noteAndLinks.focus()
    await page.keyboard.press('Enter')
    const details = detailsOf(page, 'testuser/test-repo')
    const editNote = details.getByRole('button', { name: 'Edit Note & Links' })
    await expect(editNote).toBeFocused()
    await expect(editNote).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(noteDialog(page)).toBeVisible()

    // Act and assert: Escape closes the topmost and gives the focus back
    await page.keyboard.press('Escape')
    await expect(noteDialog(page)).toBeHidden()
    await expect(details).toBeVisible()
    await expect(editNote).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(details).toBeHidden()
    await expect(noteAndLinks).toBeFocused()
  })

  test('a press beside the controls of a card opens the details', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/cockpit')
    const card = page
      .getByRole('list', { name: 'Repositories' })
      .getByRole('listitem')
      .filter({ hasText: 'testuser/another-repo' })
    const stage = await card.getByRole('combobox').boundingBox()
    const compare = await card.getByRole('checkbox').boundingBox()

    // Act: between the stage and Compare
    await page.mouse.click(
      (stage!.x + stage!.width + compare!.x) / 2,
      stage!.y + stage!.height / 2,
    )

    // Assert
    await expect(detailsOf(page, 'testuser/another-repo')).toBeVisible()
  })

  test('two repositories can be compared', async ({ page }) => {
    // Arrange
    await decide({ stage: 'Polish', next_action: 'Publish the guide' })
    await page.goto('/cockpit?view=all')

    // Act
    await page
      .getByRole('checkbox', { name: 'Compare testuser/test-repo' })
      .click()
    await page.getByRole('checkbox', { name: 'Compare laststance/nsx' }).click()
    await page.getByRole('button', { name: 'Compare', exact: true }).click()

    // Assert
    const comparison = page.getByRole('dialog', {
      name: 'Compare repositories',
    })
    await expect(
      comparison.getByRole('cell', { name: 'Publish the guide' }),
    ).toBeVisible()
    await expect(
      comparison.getByRole('cell', { name: 'No next action' }),
    ).toBeVisible()
  })

  test('shows three cards beside each other in a wide window and one on a phone, where nothing sticks out', async ({
    page,
  }) => {
    // Arrange
    await saveLinks('testuser/test-repo', [
      {
        type: 'vercel',
        url: 'https://a-very-long-preview-address-without-a-place-to-break.vercel.app',
      },
    ])
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/cockpit')
    const cards = page
      .getByRole('list', { name: 'Repositories' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { level: 2 }) })
    const readTops = async (): Promise<number[]> =>
      cards.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      )

    // Assert: wide
    await expect(cards).toHaveCount(5)
    const [first, second, third, fourth] = await readTops()
    expect([second, third]).toEqual([first, first])
    expect(fourth).toBeGreaterThan(first!)

    // Act
    await page.setViewportSize({ width: 375, height: 812 })

    // Assert: a phone
    await expect.poll(async () => new Set(await readTops()).size).toBe(5)
    const main = page.getByRole('main')
    expect(
      await main.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ).toBe(0)
    await page
      .getByRole('button', { name: 'Note & links (1) of testuser/test-repo' })
      .click()
    const details = detailsOf(page, 'testuser/test-repo')
    await expect(details).toHaveCSS('width', '375px')
    expect(
      await details.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ).toBe(0)
  })

  test('offers to sign in when GitHub refuses the token, and leads back here', async ({
    page,
  }) => {
    // Arrange
    await useGitHubScenario(page, 'token-rejected')

    // Act
    await page.goto('/cockpit')

    // Assert
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=/cockpit',
    )
  })
})
