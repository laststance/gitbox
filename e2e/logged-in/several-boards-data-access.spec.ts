/**
 * A Repository on Several Boards, Data Access E2E Tests
 *
 * What the database itself does with a second card of a repository (issue
 * #461), asked through the REST API the way any signed-in browser can.
 *
 * `user_settings.allow_repository_on_several_boards` is off at first. The
 * trigger `check_other_cards_of_repository` reads it when a card is added. One
 * card for each board stays the rule of two unique indexes. The rule with the
 * setting off is in `one-repo-across-boards.spec.ts`.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import {
  BOARD_IDS,
  OTHER_USER,
  STATUS_IDS,
  TEST_USER_ID,
  WORK_PROJECTS_STATUS_IDS,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
  querySupabase,
  resetRepoCards,
  resetUserSettings,
} from '../helpers/db-query'

/** A repository only this spec puts on a board. */
const REPOSITORY = {
  repo_owner: 'testuser',
  repo_name: 'on-several-boards',
  github_repo_id: 461_001,
}

const ON_TEST_BOARD = {
  board_id: BOARD_IDS.testBoard,
  status_id: STATUS_IDS.planning,
}
const ON_WORK_PROJECTS = {
  board_id: BOARD_IDS.workProjects,
  status_id: WORK_PROJECTS_STATUS_IDS.backlog,
}

const UNIQUE_VIOLATION = '23505'

type CardRow = { board_id: string; status_id: string } & {
  repo_owner: string
  repo_name: string
  github_repo_id?: number | null
}

/** Adds cards in one request, as the test user. */
const addCards = async (...cards: CardRow[]) =>
  createTestUserSupabaseClient()
    .from('repocard')
    .insert(cards.map((card) => ({ ...card, order: 0, meta: {} })))
    .select('id')

/** The cards of the test user with this name, by the board they are on. */
async function boardsWith(repoName: string): Promise<string[]> {
  const cards = await querySupabase<{ board_id: string; user_id: string }>(
    'repocard',
    { repo_name: repoName, user_id: TEST_USER_ID },
  )
  return cards.map(({ board_id }) => board_id).sort()
}

async function allowSeveralBoards(isAllowed: boolean): Promise<void> {
  const { error } = await createTestUserSupabaseClient()
    .from('user_settings')
    .upsert(
      { user_id: TEST_USER_ID, allow_repository_on_several_boards: isAllowed },
      { onConflict: 'user_id' },
    )
  if (error) throw new Error(`allowSeveralBoards failed: ${error.message}`)
}

/** Takes the memories of this spec away: they stay when a card goes. */
async function removeMemories(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .delete()
    .in('repo_name', ['on-several-boards', 'renamed-on-github'])
  if (error) throw new Error(`removeMemories failed: ${error.message}`)
}

async function resetAll(): Promise<void> {
  await resetRepoCards()
  await removeMemories()
  await resetUserSettings()
}
test.beforeEach(resetAll)
test.afterAll(resetAll)

// Value: protects=with the setting on a repository is on two boards, each card with a column of its own, and never twice on one; fails_when=the trigger does not read the setting of the user, or the rule of a board goes with that of the user; why_new=new trigger and new indexes; seam=none; no_claim=what the picker offers
test('with the setting on: a card on each board, and one for each board', async () => {
  // Arrange
  await allowSeveralBoards(true)

  // Act and assert: a second board
  expect((await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })).error).toBeNull()
  expect(
    (await addCards({ ...ON_WORK_PROJECTS, ...REPOSITORY })).error,
  ).toBeNull()
  expect(await boardsWith('on-several-boards')).toEqual(
    [BOARD_IDS.testBoard, BOARD_IDS.workProjects].sort(),
  )

  // Act and assert: the same board, in other letters and under another name
  const inOtherLetters = await addCards({
    ...ON_TEST_BOARD,
    ...REPOSITORY,
    repo_name: 'ON-SEVERAL-BOARDS',
  })
  expect(inOtherLetters.error?.code).toBe(UNIQUE_VIOLATION)
  const underAnotherName = await addCards({
    ...ON_TEST_BOARD,
    ...REPOSITORY,
    repo_name: 'renamed-on-github',
  })
  expect(underAnotherName.error?.code).toBe(UNIQUE_VIOLATION)
})

// Value: protects=the setting is of the user whose card it is; fails_when=any row with the setting on is enough; why_new=new trigger; seam=the other user is a row of the seed; no_claim=none beyond protects
test('the setting of another user does not count', async () => {
  // Arrange
  const { error } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .upsert({
      user_id: OTHER_USER.id,
      allow_repository_on_several_boards: true,
    })
  expect(error).toBeNull()
  await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })

  // Act
  const second = await addCards({ ...ON_WORK_PROJECTS, ...REPOSITORY })

  // Assert
  expect(second.error?.code).toBe(UNIQUE_VIOLATION)
  const { error: cleanupError } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .delete()
    .eq('user_id', OTHER_USER.id)
  expect(cleanupError).toBeNull()
})

// Value: protects=a card that is written again is no second card of its repository; fails_when=the trigger counts the card itself; why_new=an upsert passes the triggers of an insert; seam=none, the app itself sends no upsert of a card; no_claim=none beyond protects
test('off: an upsert of a card that is there changes it', async () => {
  // Arrange
  const added = await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })
  const [card] = added.data ?? []
  if (!card) throw new Error('The card of this test was not added')

  // Act
  const { error } = await createTestUserSupabaseClient()
    .from('repocard')
    .upsert({ id: card.id, ...ON_TEST_BOARD, ...REPOSITORY, order: 5 })

  // Assert
  expect(error).toBeNull()
  expect(
    await querySupabase('repocard', { repo_name: 'on-several-boards' }),
  ).toEqual([expect.objectContaining({ id: card.id, order: 5 })])
})

// Value: protects=two tabs that add the same repository to two boards at the same moment end with one card while the setting is off; fails_when=the trigger looks before the other transaction has committed: the lock for the user is gone; why_new=an index did this, and a trigger does not by itself; seam=ten requests at once stand in for two tabs; no_claim=an order between them
test('off: of ten adds at the same moment one is stored', async () => {
  // Act
  const answers = await Promise.all(
    Array.from({ length: 10 }, async (_, index) =>
      addCards({
        ...(index % 2 === 0 ? ON_TEST_BOARD : ON_WORK_PROJECTS),
        ...REPOSITORY,
      }),
    ),
  )

  // Assert
  expect(answers.filter(({ error }) => error === null)).toHaveLength(1)
  for (const { error } of answers) {
    if (error) expect(error.code).toBe(UNIQUE_VIOLATION)
  }
  expect(await boardsWith('on-several-boards')).toHaveLength(1)
})

// Value: protects=an add of several repositories stores all or none, as before; fails_when=the rows before the refused one stay; why_new=the refusal comes from a trigger now; seam=none; no_claim=what the picker tells the user
test('off: a batch with one refused repository stores nothing', async () => {
  // Arrange
  await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })

  // Act
  const batch = await addCards(
    {
      ...ON_WORK_PROJECTS,
      repo_owner: 'testuser',
      repo_name: 'renamed-on-github',
      github_repo_id: 461_002,
    },
    { ...ON_WORK_PROJECTS, ...REPOSITORY },
  )

  // Assert
  expect(batch.error?.code).toBe(UNIQUE_VIOLATION)
  expect(await boardsWith('renamed-on-github')).toEqual([])
})

// Value: protects=after a rename on GitHub every card and the note have the new name; fails_when=the trigger refuses the second card of the same statement, or the memory is renamed for one card only; why_new=one statement renames several cards now; seam=the statement is sent by hand; no_claim=that the app sends it
test('one update gives both cards and the memory the new name', async () => {
  // Arrange
  await allowSeveralBoards(true)
  await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })
  await addCards({ ...ON_WORK_PROJECTS, ...REPOSITORY })
  const supabase = createTestUserSupabaseClient()
  const memory = await supabase
    .from('projectinfo')
    .insert({ ...REPOSITORY, comment: 'Ship the guide' })
  expect(memory.error).toBeNull()

  // Act
  const { error } = await supabase
    .from('repocard')
    .update({ repo_name: 'renamed-on-github' })
    .eq('github_repo_id', REPOSITORY.github_repo_id)

  // Assert
  expect(error).toBeNull()
  expect(await boardsWith('renamed-on-github')).toHaveLength(2)
  expect(await boardsWith('on-several-boards')).toEqual([])
  expect(
    await querySupabase('projectinfo', { repo_name: 'renamed-on-github' }),
  ).toEqual([
    expect.objectContaining({
      comment: 'Ship the guide',
      github_repo_id: REPOSITORY.github_repo_id,
    }),
  ])
})

// Value: protects=two repositories never share a name, so a card shows the note of its own repository; fails_when=the setting lets a second repository take the name; why_new=the unique name of a user went with the index; seam=none; no_claim=a card without an id, which GitHub has not confirmed
test('on: the name of another repository is refused, for a new card and for a rename', async () => {
  // Arrange
  await allowSeveralBoards(true)
  await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })
  const other = { ...REPOSITORY, github_repo_id: 461_002 }

  // Act
  const added = await addCards({ ...ON_WORK_PROJECTS, ...other })
  await addCards({
    ...ON_WORK_PROJECTS,
    ...other,
    repo_name: 'renamed-on-github',
  })
  const renamed = await createTestUserSupabaseClient()
    .from('repocard')
    .update({ repo_name: 'On-Several-Boards' })
    .eq('github_repo_id', 461_002)

  // Assert
  expect(added.error?.code).toBe(UNIQUE_VIOLATION)
  expect(renamed.error?.code).toBe(UNIQUE_VIOLATION)
  expect(await boardsWith('on-several-boards')).toEqual([BOARD_IDS.testBoard])
})

// Value: protects=a note saved under the name of a card does not vanish when the card gets its id; fails_when=the id is stored although another memory has it, and the card shows that one from then on; why_new=two cards of a repository can have one with an id and one without; seam=the rows are written by hand; no_claim=how often it happens
test('an id that would hide what is saved under the name is refused', async () => {
  // Arrange: a card without an id, its note, and another note that has the id
  const added = await addCards({
    ...ON_TEST_BOARD,
    ...REPOSITORY,
    github_repo_id: null,
  })
  const [card] = added.data ?? []
  if (!card) throw new Error('The card of this test was not added')
  const { error: seedError } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .insert([
      {
        user_id: TEST_USER_ID,
        repo_owner: 'testuser',
        repo_name: 'on-several-boards',
        github_repo_id: null,
        note: 'Saved under the name',
      },
      {
        user_id: TEST_USER_ID,
        repo_owner: 'testuser',
        repo_name: 'renamed-on-github',
        github_repo_id: REPOSITORY.github_repo_id,
        note: 'Saved under the id',
      },
    ])
  expect(seedError).toBeNull()

  // Act
  const { error } = await createTestUserSupabaseClient()
    .from('repocard')
    .update({ github_repo_id: REPOSITORY.github_repo_id })
    .eq('id', card.id)

  // Assert
  expect(error?.code).toBe(UNIQUE_VIOLATION)
  expect(
    await querySupabase('repocard', { repo_name: 'on-several-boards' }),
  ).toEqual([expect.objectContaining({ github_repo_id: null })])
})

// Value: protects=turning the setting off takes no card and locks none: each can still be moved and renamed, and only a new one is refused; fails_when=an update asks for the setting; why_new=the setting can be turned off with two cards there; seam=the updates are sent by hand; no_claim=the drag on the page
test('off again: both cards stay and can be changed, a third one is refused', async () => {
  // Arrange
  await allowSeveralBoards(true)
  await addCards({ ...ON_TEST_BOARD, ...REPOSITORY })
  await addCards({ ...ON_WORK_PROJECTS, ...REPOSITORY })
  const supabase = createTestUserSupabaseClient()

  // Act
  await allowSeveralBoards(false)
  const moved = await supabase
    .from('repocard')
    .update({ status_id: WORK_PROJECTS_STATUS_IDS.active, order: 3 })
    .eq('repo_name', 'on-several-boards')
    .eq('board_id', BOARD_IDS.workProjects)
    .select('id')
  const renamed = await supabase
    .from('repocard')
    .update({ repo_name: 'renamed-on-github' })
    .eq('github_repo_id', REPOSITORY.github_repo_id)
    .select('id')

  // Assert
  expect(moved.data).toHaveLength(1)
  expect(renamed.data).toHaveLength(2)
  const { data: board, error: boardError } = await supabase.rpc(
    'create_board_with_status_lists',
    {
      p_name: 'Third Board',
      p_columns: [{ name: 'Backlog', color: '#8b7355' }],
    },
  )
  expect(boardError).toBeNull()
  const third = board as { id: string }
  const [column] = await querySupabase<{ id: string }>('statuslist', {
    board_id: third.id,
  })
  const refused = await addCards({
    ...REPOSITORY,
    repo_name: 'renamed-on-github',
    board_id: third.id,
    status_id: column!.id,
  })
  expect(refused.error?.code).toBe(UNIQUE_VIOLATION)
  const { error: cleanupError } = await createServiceRoleSupabaseClient()
    .from('board')
    .delete()
    .eq('id', third.id)
  expect(cleanupError).toBeNull()
})
