/**
 * MCP endpoint E2E — the agent flow end to end
 *
 * `/api/mcp` is the JSON-RPC surface agents call ("add the drinkgo repository
 * to the Laststance board"). These tests POST `tools/call` envelopes through
 * the real route, with the access token of an agent that signed in at the real
 * Supabase Auth. Tool dispatch, service-role queries and the MSW-backed GitHub
 * verification all run for real:
 * - add_repository_to_board places a repository the mock GitHub confirms, and
 *   refuses a private one in the words of one that does not exist
 * - add_project_links merges into project memory without touching the note
 * - get_project_info reads the same memory back
 * - the v1 tools draft a plan, list it, tick it and close it, on the table's
 *   own checks and version check; the queue lists no plan of another user
 * - move_card moves a card through the database function as the service role
 * - the agent of another user meets none of it
 *
 * How an agent gets its token, and what it is told without one, is in
 * `agent-connection.spec.ts`. The repository is `octocat/hello-world`: public,
 * and on no board of the seed, so the add is a real insert rather than a skip.
 */

import { test, expect } from '../fixtures/coverage'
import { callMcpTool } from '../helpers/call-mcp-tool'
import { connectAgent, removeAgents } from '../helpers/connect-agent'
import {
  BOARD_IDS,
  OTHER_USER,
  REAL_AUTH,
  STATUS_IDS,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
} from '../helpers/db-query'

const REPO_OWNER = 'octocat'
const REPO_NAME = 'hello-world'
const BOARD_NAME = 'Test Board'
/** A repository the second user has a card of, and gets a plan for. */
const OTHER_USERS_PLANNED_REPO = 'testuser/test-repo'

/** The agent of the test user, connected once for all tests of this file. */
let agent: Awaited<ReturnType<typeof connectAgent>>

/** Call a tool as the agent of the test user. */
async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return callMcpTool(name, args, agent.accessToken)
}

/**
 * Drop the card and memory a test leaves behind, and the second user's draft
 * of testuser/test-repo, so each write test starts clean.
 *
 * All three deletes are attempted before any throw — teardown must not skip
 * a cleanup because an earlier one failed.
 */
async function removeRepositoryArtifacts(): Promise<void> {
  const service = createServiceRoleSupabaseClient()
  const cardDelete = await service
    .from('repocard')
    .delete()
    .eq('repo_owner', REPO_OWNER)
    .in('board_id', [
      '00000000-0000-0000-0000-000000000100',
      '00000000-0000-0000-0000-000000000101',
    ])
  const memoryDelete = await service
    .from('projectinfo')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .eq('repo_owner', REPO_OWNER)
  const otherUsersMemoryDelete = await service
    .from('projectinfo')
    .delete()
    .eq('user_id', OTHER_USER.id)
    .eq('repo_key', OTHER_USERS_PLANNED_REPO)

  const failures: string[] = []
  if (cardDelete.error) {
    failures.push(`repocard delete — ${cardDelete.error.message}`)
  }
  if (memoryDelete.error) {
    failures.push(`projectinfo delete — ${memoryDelete.error.message}`)
  }
  if (otherUsersMemoryDelete.error) {
    failures.push(
      `projectinfo delete of the second user — ${otherUsersMemoryDelete.error.message}`,
    )
  }
  if (failures.length > 0) {
    throw new Error(
      `Failed to remove test repository artifacts: ${failures.join('; ')}`,
    )
  }
}

/**
 * The card of octocat/hello-world as it is stored.
 * @returns Its column and its place in that column.
 */
async function readPlaceOfCard(): Promise<{
  status_id: string
  order: number
}> {
  // The second user has a card of the same repository
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('repocard')
    .select('status_id, order')
    .eq('user_id', TEST_USER_ID)
    .eq('repo_owner', REPO_OWNER)
    .eq('repo_name', REPO_NAME)
    .single()
  if (error) throw new Error(`readPlaceOfCard failed: ${error.message}`)
  return data
}

/**
 * Give the second user's memory of testuser/test-repo a v1 draft. The MCP
 * endpoint runs on the service-role client, where row level security does
 * not apply, so only the owner filter of each query keeps this plan out of
 * what the agent of the test user is answered.
 */
async function saveV1DraftOfAnotherUser(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .insert({
      user_id: OTHER_USER.id,
      repo_owner: 'testuser',
      repo_name: 'test-repo',
      v1_definition: 'Another user can open the test repository.',
      v1_steps: [{ text: 'README.md exists', done: false }],
    })
  if (error) {
    throw new Error(`saveV1DraftOfAnotherUser failed: ${error.message}`)
  }
}

/**
 * Approve the plan of octocat/hello-world, which no tool can do: the
 * owner presses Approve in the app.
 */
async function approvePlanAsOwner(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .update({ v1_approved_at: '2026-12-26T09:00:00Z' })
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', 'octocat/hello-world')
  if (error) throw new Error(`approvePlanAsOwner failed: ${error.message}`)
}

test.describe('MCP endpoint', REAL_AUTH, () => {
  test.beforeAll(async () => {
    agent = await connectAgent(TEST_USER_ID, 'mcp-api.spec')
  })

  test.afterAll(async () => {
    await removeAgents([agent.clientId])
  })

  // Each write test owns the repository's state: a card the previous test
  // placed would turn this test's first add into a skip (addedCount 0).
  test.beforeEach(async () => {
    await removeRepositoryArtifacts()
  })

  test.afterEach(async () => {
    await removeRepositoryArtifacts()
  })

  // The supported agent flow: place a repository, then attach dashboard
  // links, then read the memory back — all through the MCP envelope.
  test('adds a repository, merges project links, and reads them back', async () => {
    // Act 1 — place octocat/hello-world on the Test Board
    const added = await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Assert 1 — the card is reported with the GitHub-confirmed names
    expect(added).toMatchObject({
      ok: true,
      board: { name: BOARD_NAME },
      addedCount: 1,
      cards: [{ repoOwner: 'octocat', repoName: 'hello-world' }],
      skipped: [],
    })
    const cardId = (added['cards'] as { id: string }[])[0]!.id
    expect(cardId).toBeTruthy()

    // Arrange 2 — the repository already has memory: a note and one link
    // saved earlier, which the merge must not drop. `github_repo_id: 6` is
    // the id the MSW GitHub mock confirms for octocat/hello-world.
    const service = createServiceRoleSupabaseClient()
    const { error: seedError } = await service.from('projectinfo').insert({
      user_id: TEST_USER_ID,
      repo_owner: REPO_OWNER,
      repo_name: REPO_NAME,
      github_repo_id: 6,
      note: 'deployment notes saved earlier',
      comment: '',
      links: [{ type: 'docs', url: 'https://docs.hello-world.dev' }],
    })
    expect(seedError).toBeNull()

    // Act 2 — merge two dashboard links into the existing memory
    const linked = await callTool('add_project_links', {
      repo: 'octocat/hello-world',
      links: [
        { type: 'vercel', url: 'https://hello-world.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Assert 2 — the seeded link is kept and the new links land after it
    expect(linked).toEqual({
      ok: true,
      repo: 'octocat/hello-world',
      cardId,
      links: [
        { type: 'docs', url: 'https://docs.hello-world.dev' },
        { type: 'vercel', url: 'https://hello-world.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Assert 2b — the stored row kept the seeded note and link: the merge
    // wrote links only
    const { data: memoryRow, error: memoryError } = await service
      .from('projectinfo')
      .select('note, links')
      .eq('user_id', TEST_USER_ID)
      .eq('repo_key', 'octocat/hello-world')
      .single()
    expect(memoryError).toBeNull()
    expect(memoryRow).toEqual({
      note: 'deployment notes saved earlier',
      links: [
        { type: 'docs', url: 'https://docs.hello-world.dev' },
        { type: 'vercel', url: 'https://hello-world.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Act 3 — read the same memory back
    const info = await callTool('get_project_info', {
      repo: 'octocat/hello-world',
    })

    // Assert 3 — note, seeded link and new links round-trip through projectinfo
    expect(info).toMatchObject({
      ok: true,
      repo: 'octocat/hello-world',
      cardId,
      boardName: BOARD_NAME,
      note: 'deployment notes saved earlier',
      links: [
        { type: 'docs', url: 'https://docs.hello-world.dev' },
        { type: 'vercel', url: 'https://hello-world.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })
  })

  // The idempotent re-call: the same add answers ok with the repository in
  // `skipped`, never a second card.
  test('skips a repository that is already placed', async () => {
    // Arrange — the repository is on the board already; the first call must
    // actually have placed it, or the skip below proves nothing
    const placed = await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })
    expect(placed).toMatchObject({
      ok: true,
      addedCount: 1,
      cards: [{ repoOwner: 'octocat', repoName: 'hello-world' }],
      skipped: [],
    })

    // Act
    const again = await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Assert
    expect(again).toMatchObject({
      ok: true,
      addedCount: 0,
      cards: [],
      skipped: [
        {
          fullName: 'octocat/hello-world',
          reason: 'this-board',
          boardName: BOARD_NAME,
        },
      ],
    })
  })

  // GitHub calls octocat/hello-old-world octocat/hello-world now. The card and
  // its memory are from before the rename; the agent knows the new name only.
  for (const { when, githubRepoId } of [
    { when: 'has its GitHub id', githubRepoId: 6 },
    { when: 'has no GitHub id yet', githubRepoId: null },
  ]) {
    test(`finds the note of a renamed repository by its new name when the card ${when}`, async () => {
      // Arrange
      const service = createServiceRoleSupabaseClient()
      const card = await service.from('repocard').insert({
        board_id: BOARD_IDS.testBoard,
        status_id: STATUS_IDS.planning,
        repo_owner: 'octocat',
        repo_name: 'hello-old-world',
        github_repo_id: githubRepoId,
        order: 7,
      })
      expect(card.error).toBeNull()
      const memory = await service.from('projectinfo').insert({
        user_id: TEST_USER_ID,
        repo_owner: 'octocat',
        repo_name: 'hello-old-world',
        github_repo_id: githubRepoId,
        note: 'written before the rename',
      })
      expect(memory.error).toBeNull()

      // Act
      const added = await callTool('add_repository_to_board', {
        repo: 'octocat/hello-world',
        board: BOARD_NAME,
      })
      const info = await callTool('get_project_info', {
        repo: 'octocat/hello-world',
      })

      // Assert: no second card, and the one card answers to the new name
      expect(added).toMatchObject({
        ok: true,
        addedCount: 0,
        skipped: [{ fullName: 'octocat/hello-world', reason: 'this-board' }],
      })
      expect(info).toMatchObject({
        ok: true,
        repo: 'octocat/hello-world',
        note: 'written before the rename',
      })
    })
  }

  test.describe('a repository whose name the memory of another one still has', () => {
    /**
     * Repository 60 is octocat/greeting now and has a card, but nothing saved.
     * The memory of the repository that had the name before still has it.
     * @param github_repo_id - Id of that other repository, which has no card.
     */
    async function placeGreeting(github_repo_id: number): Promise<void> {
      const service = createServiceRoleSupabaseClient()
      const memory = await service.from('projectinfo').insert({
        user_id: TEST_USER_ID,
        repo_owner: 'octocat',
        repo_name: 'greeting',
        github_repo_id,
        note: 'of the repository that was called greeting before',
      })
      expect(memory.error).toBeNull()
      const card = await service.from('repocard').insert({
        board_id: BOARD_IDS.testBoard,
        status_id: STATUS_IDS.planning,
        repo_owner: 'octocat',
        repo_name: 'greeting',
        github_repo_id: 60,
        order: 7,
      })
      expect(card.error).toBeNull()
    }

    test('gets its links and its v1 plan, and the other one keeps its note under its new name', async () => {
      // Arrange: GitHub calls repository 6 octocat/hello-world now
      await placeGreeting(6)

      // Act
      const linked = await callTool('add_project_links', {
        repo: 'octocat/greeting',
        links: [{ type: 'vercel', url: 'https://greeting.vercel.app' }],
      })
      const drafted = await callTool('set_v1_definition', {
        repo: 'octocat/greeting',
        definition: 'A visitor reads the greeting.',
        steps: ['README.md exists'],
      })

      // Assert
      expect(linked).toMatchObject({ ok: true })
      expect(drafted).toMatchObject({ ok: true, v1: { state: 'draft' } })
      const { data, error } = await createServiceRoleSupabaseClient()
        .from('projectinfo')
        .select('repo_name, github_repo_id, note, v1_definition, links')
        .eq('user_id', TEST_USER_ID)
        .eq('repo_owner', 'octocat')
        .order('repo_name')
      expect(error).toBeNull()
      expect(data).toEqual([
        {
          repo_name: 'greeting',
          github_repo_id: 60,
          note: null,
          v1_definition: 'A visitor reads the greeting.',
          links: [{ type: 'vercel', url: 'https://greeting.vercel.app' }],
        },
        {
          repo_name: 'hello-world',
          github_repo_id: 6,
          note: 'of the repository that was called greeting before',
          v1_definition: null,
          links: {},
        },
      ])
    })

    test('hears how the user frees the name when GitHub does not show the other one to this server', async () => {
      // Arrange: GitHub answers 404 for repository 404404
      await placeGreeting(404404)

      // Act
      const linked = await callTool('add_project_links', {
        repo: 'octocat/greeting',
        links: [{ type: 'vercel', url: 'https://greeting.vercel.app' }],
      })

      // Assert
      expect(linked).toEqual({
        ok: false,
        code: 'OPERATION_FAILED',
        error: 'Memory belongs to another repository',
        hints: {
          hint: 'saving the note of this repository in GitBox can free its name: ask the user to do that once, then run the call again',
        },
      })
    })
  })

  // PostgreSQL stores neither: without the check the agent hears that the
  // database refused the request, and not which argument to change
  test('names the argument with a character that cannot be stored, and stores nothing', async () => {
    // Arrange
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Act
    const drafted = await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: 'A visitor reads\u0000 the greeting.',
      steps: ['half an emoji \ud83d'],
    })
    const linked = await callTool('add_project_links', {
      repo: 'octocat/hello-world',
      links: [{ type: 'ver\u0000cel', url: 'https://greeting.vercel.app' }],
    })

    // Assert
    expect(drafted).toMatchObject({
      ok: false,
      code: 'INVALID_V1_PLAN',
      error: expect.stringMatching(/^definition: .* steps\.0: /) as string,
    })
    expect(linked).toMatchObject({
      ok: false,
      code: 'INVALID_LINK_TYPE',
      error: expect.stringMatching(/^links\[0\]\.type: /) as string,
    })
    const { data } = await createServiceRoleSupabaseClient()
      .from('projectinfo')
      .select('id')
      .eq('user_id', TEST_USER_ID)
      .eq('repo_owner', 'octocat')
    expect(data).toEqual([])
  })

  // The drafting agent: write a plan, read it back, find it in the queue,
  // and take it away again.
  test('drafts a v1 plan, lists it, refuses work on it, and clears it', async () => {
    // Arrange — the second user has a plan too, which the queue must not list
    await saveV1DraftOfAnotherUser()
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Act 1 — nothing is saved for the repository yet, so this creates the row
    const drafted = await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: 'A user can open the project.',
      steps: ['README.md shows the install command', 'pnpm test passes'],
    })

    // Assert 1
    const draft = {
      definition: 'A user can open the project.',
      steps: [
        { text: 'README.md shows the install command', done: false },
        { text: 'pnpm test passes', done: false },
      ],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: null,
      doneAt: null,
      state: 'draft',
      stepsLeft: 2,
    }
    expect(drafted).toMatchObject({ ok: true, v1: draft })

    // Act 2 — the same plan is on the card and in the queue
    const info = await callTool('get_project_info', {
      repo: 'octocat/hello-world',
    })
    const listed = await callTool('list_v1_queue', {})

    // Assert 2 — only repositories of the owner are listed, and only those
    // with a plan: the second user's draft of testuser/test-repo is not
    expect(info).toMatchObject({
      ok: true,
      columnId: STATUS_IDS.pending,
      columnName: 'Pending',
      v1: draft,
    })
    expect(listed).toEqual({
      ok: true,
      queue: [
        {
          repo: 'octocat/hello-world',
          boardId: '00000000-0000-0000-0000-000000000100',
          boardName: BOARD_NAME,
          columnId: STATUS_IDS.pending,
          columnName: 'Pending',
          cards: [
            {
              cardId: expect.any(String),
              boardId: '00000000-0000-0000-0000-000000000100',
              boardName: BOARD_NAME,
              columnId: STATUS_IDS.pending,
              columnName: 'Pending',
            },
          ],
          state: 'draft',
          stepsLeft: 2,
          definition: 'A user can open the project.',
        },
      ],
    })

    // Act 3 — a draft is no plan to work on
    const ticked = await callTool('check_v1_step', {
      repo: 'octocat/hello-world',
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert 3
    expect(ticked).toMatchObject({ ok: false, code: 'V1_NOT_APPROVED' })

    // Act 4 — the agent takes its draft away
    const cleared = await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: null,
    })
    const infoAfterClear = await callTool('get_project_info', {
      repo: 'octocat/hello-world',
    })

    // Assert 4
    expect(cleared).toMatchObject({ ok: true, v1: null })
    expect(infoAfterClear).toMatchObject({ ok: true, v1: null })
  })

  // The finishing agent: it works on the plan the owner approved, and cannot
  // rewrite it.
  test('ticks the steps of an approved plan and closes the repository with its release', async () => {
    // Arrange — a draft, approved by the owner
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })
    await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: 'A user can open the project.',
      steps: ['pnpm test passes'],
    })
    await approvePlanAsOwner()
    const info = await callTool('get_project_info', {
      repo: 'octocat/hello-world',
    })
    const { approvedAt } = info['v1'] as { approvedAt: string }

    // Act
    const rewritten = await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: 'Something smaller.',
      steps: ['README.md exists'],
    })
    const closedTooEarly = await callTool('mark_v1_done', {
      repo: 'octocat/hello-world',
      approvedAt,
      releaseUrl: 'https://github.com/octocat/hello-world/releases/tag/v1',
    })
    const ticked = await callTool('check_v1_step', {
      repo: 'octocat/hello-world',
      approvedAt,
      step: 'pnpm test passes',
      done: true,
    })
    const closed = await callTool('mark_v1_done', {
      repo: 'octocat/hello-world',
      approvedAt,
      releaseUrl: 'https://github.com/octocat/hello-world/releases/tag/v1',
    })

    // Assert
    expect(rewritten).toMatchObject({ ok: false, code: 'V1_PLAN_APPROVED' })
    expect(closedTooEarly).toMatchObject({
      ok: false,
      code: 'V1_STEPS_LEFT',
      hints: { steps: [{ text: 'pnpm test passes', done: false }] },
    })
    expect(ticked).toMatchObject({ ok: true, v1: { state: 'ready' } })
    expect(closed).toMatchObject({
      ok: true,
      v1: {
        definition: 'A user can open the project.',
        steps: [{ text: 'pnpm test passes', done: true }],
        releaseUrl: 'https://github.com/octocat/hello-world/releases/tag/v1',
        approvedAt,
        state: 'done',
      },
    })
  })

  // The database function checks no ownership for the service role, so the
  // tool has to: this is the real function, run as that role.
  test('moves a card to another column, and keeps its place when asked again', async () => {
    // Arrange
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Act
    const moved = await callTool('move_card', {
      repo: 'octocat/hello-world',
      column: 'planning',
    })
    const placeAfterMove = await readPlaceOfCard()
    const movedAgain = await callTool('move_card', {
      repo: 'octocat/hello-world',
      column: STATUS_IDS.planning,
    })
    const placeAfterRepeat = await readPlaceOfCard()

    // Assert
    expect(moved).toMatchObject({
      ok: true,
      moved: true,
      columnId: STATUS_IDS.planning,
      columnName: 'Planning',
    })
    expect(placeAfterMove.status_id).toBe(STATUS_IDS.planning)
    expect(movedAgain).toMatchObject({ ok: true, moved: false })
    expect(placeAfterRepeat).toEqual(placeAfterMove)
  })

  test('finds no board of another user to move a card to', async () => {
    // Arrange
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })

    // Act — a real board and column, of the second seeded user
    const moved = await callTool('move_card', {
      repo: 'octocat/hello-world',
      board: OTHER_USER.boardId,
      column: OTHER_USER.statusId,
    })

    // Assert
    expect(moved).toMatchObject({ ok: false, code: 'BOARD_NOT_FOUND' })
    expect((await readPlaceOfCard()).status_id).toBe(STATUS_IDS.pending)
  })

  // Value: protects=an agent cannot find out that a private repository exists;
  //   fails_when=the two answers differ in a word, or the private one is
  //   added; why_new=the server had one user, whose repositories these were;
  //   seam=none; no_claim=GitHub is a stand-in that shows its token both
  test('refuses a private repository in the words of one that does not exist', async () => {
    // Act
    const privateAdd = await callTool('add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })
    const missingAdd = await callTool('add_repository_to_board', {
      repo: 'testuser/no-such-repository',
      board: BOARD_NAME,
    })

    // Assert
    expect(privateAdd).toMatchObject({ ok: false, code: 'OPERATION_FAILED' })
    expect(privateAdd).toEqual(missingAdd)
  })

  // Value: protects=one user's agent reads and changes nothing of another
  //   user, although the service role could; fails_when=a tool forgets the
  //   owner filter; why_new=the server had one owner; seam=none; no_claim=none
  //   beyond protects
  test('the agent of another user meets nothing of the test user', async () => {
    // Arrange: a card, a link and an approved plan of the test user
    await callTool('add_repository_to_board', {
      repo: 'octocat/hello-world',
      board: BOARD_NAME,
    })
    await callTool('add_project_links', {
      repo: 'octocat/hello-world',
      links: [{ type: 'docs', url: 'https://docs.hello-world.dev' }],
    })
    await callTool('set_v1_definition', {
      repo: 'octocat/hello-world',
      definition: 'A user can open the project.',
      steps: ['pnpm test passes'],
    })
    await approvePlanAsOwner()
    const before = await callTool('get_project_info', {
      repo: 'octocat/hello-world',
    })
    const stranger = await connectAgent(OTHER_USER.id, 'mcp-api.spec stranger')
    const callAsStranger = async (
      name: string,
      args: Record<string, unknown>,
    ): Promise<Record<string, unknown>> =>
      callMcpTool(name, args, stranger.accessToken)
    const { approvedAt } = before['v1'] as { approvedAt: string }
    const repo = 'octocat/hello-world'

    try {
      // Act and assert: what it lists is its own
      const boards = await callAsStranger('list_boards', {})
      expect(boards['boards']).toEqual([
        expect.objectContaining({ id: OTHER_USER.boardId }),
      ])
      const placements = await callAsStranger('list_repo_placements', {})
      expect(
        (placements['placements'] as { boardId: string }[]).every(
          ({ boardId }) => boardId === OTHER_USER.boardId,
        ),
      ).toBe(true)
      expect(await callAsStranger('list_v1_queue', {})).toEqual({
        ok: true,
        queue: [],
      })
      expect(
        (await callAsStranger('list_link_presets', {}))['userPresets'],
      ).toEqual([])

      // Act and assert: the test user's board and card do not exist for it
      for (const [name, args, code] of [
        ['list_columns', { board: BOARD_IDS.testBoard }, 'BOARD_NOT_FOUND'],
        [
          'add_repository_to_board',
          { repo, board: BOARD_IDS.testBoard },
          'BOARD_NOT_FOUND',
        ],
        ['move_card', { repo, column: STATUS_IDS.planning }, 'CARD_NOT_FOUND'],
        ['get_project_info', { repo }, 'CARD_NOT_FOUND'],
        [
          'add_project_links',
          { repo, links: [{ type: 'docs', url: 'https://evil.example' }] },
          'CARD_NOT_FOUND',
        ],
        ['set_v1_definition', { repo, definition: null }, 'CARD_NOT_FOUND'],
        [
          'check_v1_step',
          { repo, approvedAt, step: 'pnpm test passes', done: true },
          'CARD_NOT_FOUND',
        ],
        [
          'mark_v1_done',
          {
            repo,
            approvedAt,
            releaseUrl: 'https://github.com/octocat/hello-world/releases/tag/1',
          },
          'CARD_NOT_FOUND',
        ],
      ] as const) {
        expect(await callAsStranger(name, args), name).toMatchObject({
          ok: false,
          code,
        })
      }

      // Assert: nothing of the test user changed
      expect(
        await callTool('get_project_info', { repo: 'octocat/hello-world' }),
      ).toEqual(before)
    } finally {
      await removeAgents([stranger.clientId])
    }
  })
})
