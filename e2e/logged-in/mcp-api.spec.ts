/**
 * MCP endpoint E2E — the agent flow end to end
 *
 * `/api/mcp` is the JSON-RPC surface agents call ("add the drinkgo repository
 * to the Laststance board"). These tests POST `tools/call` envelopes through
 * the real route — bearer gate, tool dispatch, service-role queries and the
 * MSW-backed GitHub verification all run for real:
 * - a missing bearer never reaches MCP (401, not a JSON-RPC error)
 * - add_repository_to_board places a repository the mock GitHub confirms
 * - add_project_links merges into project memory without touching the note
 * - get_project_info reads the same memory back
 * - the v1 tools draft a plan, list it, tick it and close it, on the table's
 *   own checks and version check; the queue lists no plan of another user
 * - move_card moves a card through the database function as the service role
 *
 * The repository is `testuser/private-project`: the only mock GitHub repo
 * that sits on none of the test user's boards, so the add is a real insert
 * rather than a skip.
 */

import type { APIRequestContext } from '@playwright/test'

import { test, expect } from '../fixtures/coverage'
import {
  OTHER_USER,
  STATUS_IDS,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
} from '../helpers/db-query'

// Same literal as scripts/e2e-parallel.sh and playwright.config.ts; the env
// read keeps a local override possible.
const MCP_TOKEN =
  process.env.GITBOX_MCP_TOKEN ??
  '9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c5b4a39281706f5e4d3c2b1a'

const REPO_OWNER = 'testuser'
const REPO_NAME = 'private-project'
const BOARD_NAME = 'Test Board'
/** A repository the second user has a card of, and gets a plan for. */
const OTHER_USERS_PLANNED_REPO = 'testuser/test-repo'

let requestId = 0

/**
 * POST one `tools/call` JSON-RPC envelope and unwrap the tool payload.
 *
 * The streamable-HTTP transport frames the answer as SSE, so the JSON-RPC
 * response is parsed out of the `data:` line; the tool result itself is the
 * JSON text inside `result.content[0]`.
 */
async function callMcpTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await request.post('/api/mcp', {
    headers: {
      authorization: `Bearer ${MCP_TOKEN}`,
      // The transport refuses a POST that cannot take an event stream
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    data: {
      jsonrpc: '2.0',
      id: ++requestId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  })
  expect(response.status()).toBe(200)

  const body = await response.text()
  const dataLine = body.split('\n').find((line) => line.startsWith('data:'))
  expect(dataLine, 'SSE response carries a data line').toBeTruthy()

  const rpc = JSON.parse(dataLine!.slice('data:'.length)) as {
    result?: { content?: { type: string; text: string }[] }
  }
  const text = rpc.result?.content?.[0]?.text
  expect(text, 'tool result carries JSON text').toBeTruthy()

  return JSON.parse(text!) as Record<string, unknown>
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
    .eq('repo_name', REPO_NAME)
    .in('board_id', [
      '00000000-0000-0000-0000-000000000100',
      '00000000-0000-0000-0000-000000000101',
    ])
  const memoryDelete = await service
    .from('projectinfo')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .eq('repo_owner', REPO_OWNER)
    .eq('repo_name', REPO_NAME)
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
 * The card of testuser/private-project as it is stored.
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
 * what the configured owner is answered.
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
 * Approve the plan of testuser/private-project, which no tool can do: the
 * owner presses Approve in the app.
 */
async function approvePlanAsOwner(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .update({ v1_approved_at: '2026-12-26T09:00:00Z' })
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', 'testuser/private-project')
  if (error) throw new Error(`approvePlanAsOwner failed: ${error.message}`)
}

test.describe('MCP endpoint', () => {
  // Each write test owns the repository's state: a card the previous test
  // placed would turn this test's first add into a skip (addedCount 0).
  test.beforeEach(async () => {
    await removeRepositoryArtifacts()
  })

  test.afterEach(async () => {
    await removeRepositoryArtifacts()
  })

  // A request without the bearer must not reach MCP at all: 401 and the
  // UNAUTHORIZED envelope, not a JSON-RPC dispatch.
  test('rejects a call without a bearer before MCP dispatch', async ({
    request,
  }) => {
    // Arrange
    const call = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'list_boards', arguments: {} },
    }

    // Act
    const response = await request.post('/api/mcp', {
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      data: call,
    })

    // Assert
    expect(response.status()).toBe(401)
    const body = (await response.json()) as { ok: boolean; code: string }
    expect(body).toEqual({
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Missing bearer token',
    })
    expect(response.headers()['cache-control']).toBe('no-store')
  })

  // The supported agent flow: place a repository, then attach dashboard
  // links, then read the memory back — all through the MCP envelope.
  test('adds a repository, merges project links, and reads them back', async ({
    request,
  }) => {
    // Act 1 — place testuser/private-project on the Test Board
    const added = await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })

    // Assert 1 — the card is reported with the GitHub-confirmed names
    expect(added).toMatchObject({
      ok: true,
      board: { name: BOARD_NAME },
      addedCount: 1,
      cards: [{ repoOwner: 'testuser', repoName: 'private-project' }],
      skipped: [],
    })
    const cardId = (added['cards'] as { id: string }[])[0]!.id
    expect(cardId).toBeTruthy()

    // Arrange 2 — the repository already has memory: a note and one link
    // saved earlier, which the merge must not drop. `github_repo_id: 3` is
    // the id the MSW GitHub mock confirms for testuser/private-project.
    const service = createServiceRoleSupabaseClient()
    const { error: seedError } = await service.from('projectinfo').insert({
      user_id: TEST_USER_ID,
      repo_owner: REPO_OWNER,
      repo_name: REPO_NAME,
      github_repo_id: 3,
      note: 'deployment notes saved earlier',
      comment: '',
      links: [{ type: 'docs', url: 'https://docs.private-project.dev' }],
    })
    expect(seedError).toBeNull()

    // Act 2 — merge two dashboard links into the existing memory
    const linked = await callMcpTool(request, 'add_project_links', {
      repo: 'testuser/private-project',
      links: [
        { type: 'vercel', url: 'https://private-project.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Assert 2 — the seeded link is kept and the new links land after it
    expect(linked).toEqual({
      ok: true,
      repo: 'testuser/private-project',
      cardId,
      links: [
        { type: 'docs', url: 'https://docs.private-project.dev' },
        { type: 'vercel', url: 'https://private-project.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Assert 2b — the stored row kept the seeded note and link: the merge
    // wrote links only
    const { data: memoryRow, error: memoryError } = await service
      .from('projectinfo')
      .select('note, links')
      .eq('user_id', TEST_USER_ID)
      .eq('repo_key', 'testuser/private-project')
      .single()
    expect(memoryError).toBeNull()
    expect(memoryRow).toEqual({
      note: 'deployment notes saved earlier',
      links: [
        { type: 'docs', url: 'https://docs.private-project.dev' },
        { type: 'vercel', url: 'https://private-project.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })

    // Act 3 — read the same memory back
    const info = await callMcpTool(request, 'get_project_info', {
      repo: 'testuser/private-project',
    })

    // Assert 3 — note, seeded link and new links round-trip through projectinfo
    expect(info).toMatchObject({
      ok: true,
      repo: 'testuser/private-project',
      cardId,
      boardName: BOARD_NAME,
      note: 'deployment notes saved earlier',
      links: [
        { type: 'docs', url: 'https://docs.private-project.dev' },
        { type: 'vercel', url: 'https://private-project.vercel.app' },
        { type: 'supabase', url: 'https://supabase.com/dashboard/project/abc' },
      ],
    })
  })

  // The idempotent re-call: the same add answers ok with the repository in
  // `skipped`, never a second card.
  test('skips a repository that is already placed', async ({ request }) => {
    // Arrange — the repository is on the board already; the first call must
    // actually have placed it, or the skip below proves nothing
    const placed = await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })
    expect(placed).toMatchObject({
      ok: true,
      addedCount: 1,
      cards: [{ repoOwner: 'testuser', repoName: 'private-project' }],
      skipped: [],
    })

    // Act
    const again = await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })

    // Assert
    expect(again).toMatchObject({
      ok: true,
      addedCount: 0,
      cards: [],
      skipped: [
        {
          fullName: 'testuser/private-project',
          reason: 'this-board',
          boardName: BOARD_NAME,
        },
      ],
    })
  })

  // The drafting agent: write a plan, read it back, find it in the queue,
  // and take it away again.
  test('drafts a v1 plan, lists it, refuses work on it, and clears it', async ({
    request,
  }) => {
    // Arrange — the second user has a plan too, which the queue must not list
    await saveV1DraftOfAnotherUser()
    await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })

    // Act 1 — nothing is saved for the repository yet, so this creates the row
    const drafted = await callMcpTool(request, 'set_v1_definition', {
      repo: 'testuser/private-project',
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
    const info = await callMcpTool(request, 'get_project_info', {
      repo: 'testuser/private-project',
    })
    const listed = await callMcpTool(request, 'list_v1_queue', {})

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
          repo: 'testuser/private-project',
          boardId: '00000000-0000-0000-0000-000000000100',
          boardName: BOARD_NAME,
          columnId: STATUS_IDS.pending,
          columnName: 'Pending',
          state: 'draft',
          stepsLeft: 2,
          definition: 'A user can open the project.',
        },
      ],
    })

    // Act 3 — a draft is no plan to work on
    const ticked = await callMcpTool(request, 'check_v1_step', {
      repo: 'testuser/private-project',
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert 3
    expect(ticked).toMatchObject({ ok: false, code: 'V1_NOT_APPROVED' })

    // Act 4 — the agent takes its draft away
    const cleared = await callMcpTool(request, 'set_v1_definition', {
      repo: 'testuser/private-project',
      definition: null,
    })
    const infoAfterClear = await callMcpTool(request, 'get_project_info', {
      repo: 'testuser/private-project',
    })

    // Assert 4
    expect(cleared).toMatchObject({ ok: true, v1: null })
    expect(infoAfterClear).toMatchObject({ ok: true, v1: null })
  })

  // The finishing agent: it works on the plan the owner approved, and cannot
  // rewrite it.
  test('ticks the steps of an approved plan and closes the repository with its release', async ({
    request,
  }) => {
    // Arrange — a draft, approved by the owner
    await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })
    await callMcpTool(request, 'set_v1_definition', {
      repo: 'testuser/private-project',
      definition: 'A user can open the project.',
      steps: ['pnpm test passes'],
    })
    await approvePlanAsOwner()
    const info = await callMcpTool(request, 'get_project_info', {
      repo: 'testuser/private-project',
    })
    const { approvedAt } = info['v1'] as { approvedAt: string }

    // Act
    const rewritten = await callMcpTool(request, 'set_v1_definition', {
      repo: 'testuser/private-project',
      definition: 'Something smaller.',
      steps: ['README.md exists'],
    })
    const closedTooEarly = await callMcpTool(request, 'mark_v1_done', {
      repo: 'testuser/private-project',
      approvedAt,
      releaseUrl: 'https://github.com/testuser/private-project/releases/tag/v1',
    })
    const ticked = await callMcpTool(request, 'check_v1_step', {
      repo: 'testuser/private-project',
      approvedAt,
      step: 'pnpm test passes',
      done: true,
    })
    const closed = await callMcpTool(request, 'mark_v1_done', {
      repo: 'testuser/private-project',
      approvedAt,
      releaseUrl: 'https://github.com/testuser/private-project/releases/tag/v1',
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
        releaseUrl:
          'https://github.com/testuser/private-project/releases/tag/v1',
        approvedAt,
        state: 'done',
      },
    })
  })

  // The database function checks no ownership for the service role, so the
  // tool has to: this is the real function, run as that role.
  test('moves a card to another column, and keeps its place when asked again', async ({
    request,
  }) => {
    // Arrange
    await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })

    // Act
    const moved = await callMcpTool(request, 'move_card', {
      repo: 'testuser/private-project',
      column: 'planning',
    })
    const placeAfterMove = await readPlaceOfCard()
    const movedAgain = await callMcpTool(request, 'move_card', {
      repo: 'testuser/private-project',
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

  test('finds no board of another user to move a card to', async ({
    request,
  }) => {
    // Arrange
    await callMcpTool(request, 'add_repository_to_board', {
      repo: 'testuser/private-project',
      board: BOARD_NAME,
    })

    // Act — a real board and column, of the second seeded user
    const moved = await callMcpTool(request, 'move_card', {
      repo: 'testuser/private-project',
      board: OTHER_USER.boardId,
      column: OTHER_USER.statusId,
    })

    // Assert
    expect(moved).toMatchObject({ ok: false, code: 'BOARD_NOT_FOUND' })
    expect((await readPlaceOfCard()).status_id).toBe(STATUS_IDS.pending)
  })
})
