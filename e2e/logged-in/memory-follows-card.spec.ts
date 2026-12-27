/**
 * Memory Follows Card E2E Tests (issues #347 and #368)
 *
 * The note, the links, the comment and the v1 plan of a repository belong to
 * the repository, not to its name. The database keeps the id and the name of
 * that row equal to those of the card (trigger `keep_memory_with_card`), with
 * the rights of the user who changes the card. Most tests ask the database
 * directly, as any signed-in browser can; the last one goes through the picker.
 *
 * Fixtures: MSW knows octocat/hello-world (id 6) and answers its old name
 * octocat/hello-old-world with it. No card or memory of the seed has either
 * name.
 */

import { test, expect } from '../fixtures/coverage'
import {
  BOARD_IDS,
  OTHER_USER,
  STATUS_IDS,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
  resetProjectInfoComments,
  resetRepoCards,
} from '../helpers/db-query'

/** The card most tests put on the Test Board. */
const PROBE_CARD_ID = '00000000-0000-0000-0000-0000000003e1'

/** What the owner saved for the repository, with a plan they approved. */
const SAVED = {
  note: 'where to start next time',
  comment: 'nearly done',
  links: [{ type: 'docs', url: 'https://docs.example.dev' }],
  v1_definition: 'A visitor reads the greeting.',
  v1_steps: [{ text: 'README.md exists', done: false }],
  v1_approved_at: '2026-12-01T00:00:00+00:00',
}

/** Every memory a test of this file writes, for both users. */
async function removeMemoriesOfThisSpec(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .delete()
    .in('user_id', [TEST_USER_ID, OTHER_USER.id])
    .eq('repo_owner', 'octocat')
  if (error) throw new Error(`removeMemoriesOfThisSpec: ${error.message}`)
}

/**
 * Put a card on the Test Board as the test user.
 * @param repo_name - Repository of octocat.
 * @param github_repo_id - Its confirmed id, or `null` for a card from before the ids.
 */
async function placeCard(
  repo_name: string,
  github_repo_id: number | null,
): Promise<void> {
  const { error } = await createTestUserSupabaseClient()
    .from('repocard')
    .insert({
      id: PROBE_CARD_ID,
      board_id: BOARD_IDS.testBoard,
      status_id: STATUS_IDS.planning,
      repo_owner: 'octocat',
      repo_name,
      github_repo_id,
      order: 8,
    })
  if (error) throw new Error(`placeCard failed: ${error.message}`)
}

/** Save a memory with the service role, whether or not a card stands for it. */
async function saveMemory(
  repo_name: string,
  github_repo_id: number | null,
  fields: object,
  user_id: string = TEST_USER_ID,
): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .insert({
      user_id,
      repo_owner: 'octocat',
      repo_name,
      github_repo_id,
      ...fields,
    })
  if (error) throw new Error(`saveMemory failed: ${error.message}`)
}

/** Name, id and note of octocat's memories of one user, by name. */
async function readMemories(user_id: string = TEST_USER_ID) {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .select('repo_name, github_repo_id, note')
    .eq('user_id', user_id)
    .eq('repo_owner', 'octocat')
    .order('repo_name')
  if (error) throw new Error(`readMemories failed: ${error.message}`)
  return data
}

/** What the probe card shows of its repository, read as the test user. */
async function readMemoryOfCard() {
  const { data, error } = await createTestUserSupabaseClient()
    .from('repocard')
    .select(
      'repo_name, github_repo_id, projectinfo(repo_name, github_repo_id, note, comment, links, v1_definition, v1_steps, v1_approved_at)',
    )
    .eq('id', PROBE_CARD_ID)
    .single()
  if (error) throw new Error(`readMemoryOfCard failed: ${error.message}`)
  return data
}

test.describe('The memory of a repository follows its card', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test.beforeEach(async () => {
    await removeMemoriesOfThisSpec()
    await resetRepoCards()
  })

  test.afterEach(async () => {
    await removeMemoriesOfThisSpec()
    await resetRepoCards()
    await resetProjectInfoComments()
  })

  test('a card that gets its GitHub id and its new name takes everything saved for the repository along', async () => {
    // Arrange
    await placeCard('hello-old-world', null)
    await saveMemory('hello-old-world', null, SAVED)

    // Act
    const { error } = await createTestUserSupabaseClient()
      .from('repocard')
      .update({ github_repo_id: 6, repo_name: 'hello-world' })
      .eq('id', PROBE_CARD_ID)

    // Assert
    expect(error).toBeNull()
    expect(await readMemoryOfCard()).toEqual({
      repo_name: 'hello-world',
      github_repo_id: 6,
      projectinfo: { repo_name: 'hello-world', github_repo_id: 6, ...SAVED },
    })
  })

  test('a repository that takes the old name of another one shows nothing of it', async () => {
    // Arrange: the note was saved before the card had its id
    await placeCard('hello-old-world', null)
    await saveMemory('hello-old-world', null, SAVED)
    const user = createTestUserSupabaseClient()
    const confirmed = await user
      .from('repocard')
      .update({ github_repo_id: 6 })
      .eq('id', PROBE_CARD_ID)
    expect(confirmed.error).toBeNull()

    // Act: hello-old-world is hello-world now, and repository 7 has the name
    const renamed = await user
      .from('repocard')
      .update({ repo_name: 'hello-world' })
      .eq('id', PROBE_CARD_ID)
    const added = await user
      .from('repocard')
      .insert({
        board_id: BOARD_IDS.testBoard,
        status_id: STATUS_IDS.planning,
        repo_owner: 'octocat',
        repo_name: 'hello-old-world',
        github_repo_id: 7,
        order: 9,
      })
      .select('projectinfo(note)')
      .single()

    // Assert
    expect(renamed.error).toBeNull()
    expect(added.error).toBeNull()
    expect(added.data).toEqual({ projectinfo: null })
    expect((await readMemoryOfCard()).projectinfo).toMatchObject({
      note: 'where to start next time',
      v1_approved_at: '2026-12-01T00:00:00+00:00',
    })
  })

  for (const { which, github_repo_id } of [
    { which: 'a memory without an id', github_repo_id: null },
    { which: 'the memory of another repository', github_repo_id: 7 },
  ]) {
    for (const { cardHas, isSaved } of [
      { cardHas: 'its own note', isSaved: true },
      { cardHas: 'no note', isSaved: false },
    ]) {
      test(`a card with ${cardHas} does not take a name that ${which} has, and nothing changes`, async () => {
        // Arrange
        await placeCard('hello-old-world', 6)
        if (isSaved) {
          await saveMemory('hello-old-world', 6, { note: 'own note' })
        }
        await saveMemory('hello-world', github_repo_id, {
          note: 'not its note',
        })
        const memoriesBefore = await readMemories()

        // Act
        const { error } = await createTestUserSupabaseClient()
          .from('repocard')
          .update({ repo_name: 'hello-world' })
          .eq('id', PROBE_CARD_ID)

        // Assert
        expect(error?.code).toBe('23505')
        expect((await readMemoryOfCard()).repo_name).toBe('hello-old-world')
        expect(await readMemories()).toEqual(memoriesBefore)
      })
    }
  }

  test('a repository added again gives its GitHub id to what was saved before the ids, so the next one with its name does not show it', async () => {
    // Arrange
    await saveMemory('hello-old-world', null, SAVED)
    await placeCard('hello-old-world', 6)
    const user = createTestUserSupabaseClient()
    const removed = await user.from('repocard').delete().eq('id', PROBE_CARD_ID)
    expect(removed.error).toBeNull()

    // Act: repository 7 has the name now
    await placeCard('hello-old-world', 7)

    // Assert
    expect((await readMemoryOfCard()).projectinfo).toBeNull()
    expect(await readMemories()).toEqual([
      {
        repo_name: 'hello-old-world',
        github_repo_id: 6,
        note: 'where to start next time',
      },
    ])
  })

  test('a repository added again under its new name takes its v1 plan along, and the owner can change it', async () => {
    // Arrange: its card was removed before the rename
    await saveMemory('hello-old-world', 6, SAVED)

    // Act
    await placeCard('hello-world', 6)
    const ticked = await createTestUserSupabaseClient()
      .from('projectinfo')
      .update({ v1_steps: [{ text: 'README.md exists', done: true }] })
      .eq('github_repo_id', 6)
      .select('repo_name, v1_steps')

    // Assert
    expect(ticked.error).toBeNull()
    expect(ticked.data).toEqual([
      {
        repo_name: 'hello-world',
        v1_steps: [{ text: 'README.md exists', done: true }],
      },
    ])
  })

  test('a repository can be added while the memory of another one has its name, and the owner can change its own', async () => {
    // Arrange: hello-world was renamed and removed, and its note kept the name
    await saveMemory('hello-world', 7, { note: 'not its note' })
    await saveMemory('hello-old-world', 6, SAVED)

    // Act
    await placeCard('hello-world', 6)
    const ticked = await createTestUserSupabaseClient()
      .from('projectinfo')
      .update({ v1_steps: [{ text: 'README.md exists', done: true }] })
      .eq('github_repo_id', 6)
      .select('id')

    // Assert: the card shows its own memory, and the other one stays
    expect(ticked.error).toBeNull()
    expect(ticked.data).toHaveLength(1)
    expect((await readMemoryOfCard()).projectinfo).toMatchObject({
      note: 'where to start next time',
      v1_steps: [{ text: 'README.md exists', done: true }],
    })
    expect(await readMemories()).toEqual([
      {
        repo_name: 'hello-old-world',
        github_repo_id: 6,
        note: 'where to start next time',
      },
      { repo_name: 'hello-world', github_repo_id: 7, note: 'not its note' },
    ])
  })

  test('a card shows the memory with its GitHub id, not the one without an id that has its name, and takes only its own along', async () => {
    // Arrange
    await saveMemory('hello-old-world', 6, { note: 'own note' })
    await saveMemory('hello-new-world', null, { note: 'whose note is this' })
    await placeCard('hello-new-world', 6)

    // Act
    const shown = await readMemoryOfCard()
    const { error } = await createTestUserSupabaseClient()
      .from('repocard')
      .update({ repo_name: 'hello-world' })
      .eq('id', PROBE_CARD_ID)

    // Assert
    expect(shown.projectinfo).toMatchObject({ note: 'own note' })
    expect(error).toBeNull()
    expect(await readMemories()).toEqual([
      {
        repo_name: 'hello-new-world',
        github_repo_id: null,
        note: 'whose note is this',
      },
      { repo_name: 'hello-world', github_repo_id: 6, note: 'own note' },
    ])
  })

  test('the memory of another user with the same name stays as it is', async () => {
    // Arrange
    await placeCard('hello-old-world', null)
    await saveMemory('hello-old-world', null, { note: 'mine' })
    await saveMemory(
      'hello-old-world',
      null,
      { note: 'note of the other user' },
      OTHER_USER.id,
    )

    // Act: with the service role, which row level security does not stop
    const { error } = await createServiceRoleSupabaseClient()
      .from('repocard')
      .update({ github_repo_id: 6, repo_name: 'hello-world' })
      .eq('id', PROBE_CARD_ID)

    // Assert
    expect(error).toBeNull()
    expect(await readMemories(OTHER_USER.id)).toEqual([
      {
        repo_name: 'hello-old-world',
        github_repo_id: null,
        note: 'note of the other user',
      },
    ])
  })

  test('opening the picker gives an older card of a renamed repository its new name, and it keeps its comment', async ({
    page,
  }) => {
    // Arrange
    await placeCard('hello-old-world', null)
    await saveMemory('hello-old-world', null, { comment: 'from before' })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await page.waitForLoadState('networkidle')
    const card = page.locator(`[data-repo-card-id="${PROBE_CARD_ID}"]`)
    await expect(card.getByTestId('repo-name')).toHaveText(/hello-old-world/)

    // Act
    await page.getByRole('button', { name: /^add repositories$/i }).click()
    await expect(page.getByPlaceholder(/search repositories/i)).toBeVisible()

    // Assert: the id and the name arrive after the picker has its answer
    await expect
      .poll(async () => readMemories(), { timeout: 15000 })
      .toEqual([{ repo_name: 'hello-world', github_repo_id: 6, note: null }])
    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(card.getByTestId('repo-name')).toHaveText(/hello-world/)
    await expect(card.getByTestId('comment-display')).toContainText(
      'from before',
    )
  })
})
