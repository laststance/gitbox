/**
 * Unit Tests: GitBox MCP tools
 *
 * Runs the tool implementations against a stubbed Supabase client to pin the
 * pieces E2E covers only once: board name-or-id resolution, the link merge
 * that must never erase a note, and the refusal envelopes agents self-correct
 * from. The happy add path and the real constraints run in
 * `e2e/logged-in/mcp-api.spec.ts`.
 *
 * @see src/lib/mcp/tools.ts
 */

import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { lookupRepoPlacements } from '@/lib/actions/repo-card-duplicates'
import {
  addRepositoriesToBoardCore,
  moveCardToBoardCore,
} from '@/lib/actions/repo-cards-core'
import { ActionUserError } from '@/lib/actions/types'
import { lookupRepositoryByGitHubId } from '@/lib/github/verify-repository-identity'
import {
  addProjectLinks,
  addRepositoryToBoard,
  addRepositoryToBoardInputSchema,
  appendProjectNote,
  getProjectInfo,
  listLinkPresets,
  moveCard,
  resolveBoard,
  runTool,
  type McpToolContext,
} from '@/lib/mcp/tools'
import { checkRateLimit } from '@/lib/rate-limit/check'
import type { Database } from '@/lib/supabase/types'

import {
  createV1PlanDatabase,
  GITBOX_MEMORY,
  type StoredMemory,
} from '../v1-plan-database'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  logger: { info: vi.fn() },
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

// Allowed unless a test says otherwise: the real limiter would count every
// call of this file against one minute's budget.
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

vi.mock('@/lib/logger', () => ({
  createModuleLogger: () => ({
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  }),
}))

vi.mock('@/lib/actions/repo-card-duplicates', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  return { ...original, lookupRepoPlacements: vi.fn(async () => []) }
})

vi.mock('@/lib/github/verify-repository-identity', () => ({
  lookupRepositoryByGitHubId: vi.fn(),
}))

// The add path never reaches the real core in these tests (no GitHub, no
// real DB) — per-test the spy answers a result or throws the error under
// test.
vi.mock('@/lib/actions/repo-cards-core', () => ({
  addRepositoriesToBoardCore: vi.fn(),
  moveCardToBoardCore: vi.fn(),
}))

type QueryResult = {
  data: unknown
  error: { code?: string; message: string } | null
}

/**
 * Minimal stand-in for a PostgREST query builder: every filter returns the
 * same builder, and awaiting it (directly or via single / maybeSingle)
 * yields the next queued result — an array queues one answer per call,
 * repeating the last; a bare result repeats forever.
 */
function makeQuery(result: QueryResult | QueryResult[]) {
  const queue = Array.isArray(result) ? [...result] : [result]
  const next = (): QueryResult =>
    queue.length > 1 ? (queue.shift() as QueryResult) : queue[0]!
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    order: () => query,
    limit: () => query,
    range: async () => next(),
    maybeSingle: async () => next(),
    single: async () => next(),
    update: () => query,
    then: async (resolve: (value: QueryResult) => unknown) => resolve(next()),
  }
  return query
}

/** A `from` that answers per table, and the insert spy of `projectinfo`. */
function supabaseStub(tables: {
  boards: QueryResult
  statuslist?: QueryResult
  repocard: QueryResult | QueryResult[]
}) {
  const insert = vi.fn()
  // Built once so a queued repocard answer progresses across calls
  const repocardQuery = makeQuery(tables.repocard)
  const from = vi.fn((table: string) => {
    if (table === 'board') return makeQuery(tables.boards)
    if (table === 'statuslist' && tables.statuslist) {
      return makeQuery(tables.statuslist)
    }
    if (table === 'repocard') return repocardQuery
    if (table === 'projectinfo') return { insert }
    throw new Error(`Unexpected table: ${table}`)
  })
  return { from, insert }
}

function ctxWith(from: ReturnType<typeof vi.fn>): McpToolContext {
  return {
    supabase: { from } as unknown as SupabaseClient<Database>,
    ownerId: 'user-1',
    clientId: 'agent-1',
  }
}

/** The context of an agent of `user-1`, on a client that keeps a memory. */
function ctxOf(supabase: SupabaseClient<Database>): McpToolContext {
  return { supabase, ownerId: 'user-1', clientId: 'agent-1' }
}

const TWO_BOARDS: QueryResult = {
  data: [
    { id: 'board-1', name: 'Work' },
    { id: 'board-2', name: 'work' },
  ],
  error: null,
}

const NO_CARDS: QueryResult = { data: null, error: null }

/** The embed row of a card whose repository keeps a note and one link. */
const GITBOX_CARD: QueryResult = {
  data: {
    repo_owner: 'laststance',
    repo_name: 'gitbox',
    github_repo_id: null,
    board: { id: 'board-1', name: 'Work' },
    statuslist: { id: 'column-1', name: 'v1 作業中' },
    projectinfo: {
      id: 'memory-1',
      note: 'the note that must survive',
      comment: '',
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
      updated_at: '2026-11-01T00:00:00Z',
    },
  },
  error: null,
}

const GITBOX_PLACEMENT = {
  identifier: 'laststance/gitbox',
  boardId: 'board-1',
  boardName: 'Work',
  cardId: 'card-1',
  githubRepoId: null,
}

describe('resolveBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Value: protects="add the drinkgo repository to the Laststance board" resolves the name the user said, whatever its letter case; fails_when=the name match is case-sensitive; why_new=board resolution is new; seam=none; no_claim=PostgREST ilike (matching happens in code)
  test('resolves a board by name, any letter case', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: TWO_BOARDS, repocard: NO_CARDS })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'WORK')

    // Assert
    expect(resolved.status).toBe('ambiguous')
  })

  // Value: protects=one-named boards resolve without the id; fails_when=a single case-insensitive match is reported ambiguous; why_new=board resolution is new; seam=none; no_claim=PostgREST ilike
  test('resolves a board by name when only one matches', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: {
        data: [
          { id: 'board-1', name: 'Work' },
          { id: 'board-9', name: 'Laststance' },
        ],
        error: null,
      },
      repocard: NO_CARDS,
    })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'laststance')

    // Assert
    expect(resolved).toEqual({
      status: 'resolved',
      board: { id: 'board-9', name: 'Laststance' },
    })
  })

  // Value: protects=the id the agent read from list_boards resolves too; fails_when=id input is compared against names only; why_new=board resolution is new; seam=none; no_claim=uuid validation
  test('resolves a board by its id', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: {
        data: [
          { id: 'board-1', name: 'Work' },
          { id: 'board-9', name: 'Laststance' },
        ],
        error: null,
      },
      repocard: NO_CARDS,
    })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'board-9')

    // Assert
    expect(resolved).toEqual({
      status: 'resolved',
      board: { id: 'board-9', name: 'Laststance' },
    })
  })

  // Value: protects=a miss never picks a board silently, and the agent is handed what exists; fails_when=notFound loses availableBoards; why_new=board resolution is new; seam=none; no_claim=hint rendering in the MCP client
  test('answers notFound with every board of the owner', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: {
        data: [
          { id: 'board-1', name: 'Work' },
          { id: 'board-9', name: 'Laststance' },
        ],
        error: null,
      },
      repocard: NO_CARDS,
    })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'Missing')

    // Assert
    expect(resolved).toEqual({
      status: 'notFound',
      availableBoards: [
        { id: 'board-1', name: 'Work' },
        { id: 'board-9', name: 'Laststance' },
      ],
    })
  })

  // Value: protects=a board named like another board's UUID stays selectable by its real id — the id match wins before name matching; fails_when=name and id matches merge into one ambiguous set; why_new=id-first resolution is new; seam=none; no_claim=uuid validation
  test('resolves the board an id names even when another board carries that id as its name', async () => {
    // Arrange: board-1's name is the id of board-9
    const { from } = supabaseStub({
      boards: {
        data: [
          { id: 'board-1', name: 'board-9' },
          { id: 'board-9', name: 'Laststance' },
        ],
        error: null,
      },
      repocard: NO_CARDS,
    })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'board-9')

    // Assert
    expect(resolved).toEqual({
      status: 'resolved',
      board: { id: 'board-9', name: 'Laststance' },
    })
  })

  // Value: protects=two boards sharing a name are never picked between silently; fails_when=the first match wins; why_new=board resolution is new; seam=none; no_claim=which board the caller should choose (the id is offered)
  test('answers ambiguous with the matching boards', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: TWO_BOARDS, repocard: NO_CARDS })
    const supabase = { from } as unknown as SupabaseClient<Database>

    // Act
    const resolved = await resolveBoard(supabase, 'user-1', 'work')

    // Assert
    expect(resolved).toEqual({
      status: 'ambiguous',
      matches: [
        { id: 'board-1', name: 'Work' },
        { id: 'board-2', name: 'work' },
      ],
    })
  })
})

describe('add_repository_to_board board resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Value: protects=the tool surfaces the board list when the name matches nothing, instead of a bare error; fails_when=the envelope lacks availableBoards; why_new=tool-level envelope is new; seam=none; no_claim=MCP transport
  test('answers BOARD_NOT_FOUND with the boards that exist', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: {
        data: [{ id: 'board-9', name: 'Laststance' }],
        error: null,
      },
      repocard: NO_CARDS,
    })

    // Act
    const result = await addRepositoryToBoard(ctxWith(from), {
      repo: 'laststance/drinkgo',
      board: 'Missing',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'BOARD_NOT_FOUND',
      error: 'No board named "Missing"',
      hints: { availableBoards: [{ id: 'board-9', name: 'Laststance' }] },
    })
  })

  // Value: protects=same-named boards are never picked between silently; fails_when=the tool inserts into the first match; why_new=tool-level envelope is new; seam=none; no_claim=MCP transport
  test('answers AMBIGUOUS_BOARD with the candidates', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: TWO_BOARDS, repocard: NO_CARDS })

    // Act
    const result = await addRepositoryToBoard(ctxWith(from), {
      repo: 'laststance/drinkgo',
      board: 'work',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'AMBIGUOUS_BOARD',
      error: 'Several boards match "work" — pass the board id instead',
      hints: {
        matches: [
          { id: 'board-1', name: 'Work' },
          { id: 'board-2', name: 'work' },
        ],
      },
    })
  })

  // Value: protects=a malformed repo string is refused before any GitHub or board work; fails_when="not-a-repo" reaches verification; why_new=tool arg validation is new; seam=none; no_claim=schema-level rejection (handler validates too)
  test('answers INVALID_REPO for a repo that is not owner/name', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: TWO_BOARDS, repocard: NO_CARDS })

    // Act
    const result = await addRepositoryToBoard(ctxWith(from), {
      repo: 'just-a-name',
      board: 'work',
    })

    // Assert
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ code: 'INVALID_REPO' })
  })
})

describe('add_repository_to_board input schema', () => {
  // Value: protects=statusId '' is refused by argument validation instead of
  //   slipping past z.string() and silently landing the card in the first
  //   column; fails_when=the min(1) is dropped from the schema, so the
  //   handler's `args.statusId ? … : {}` spread reads '' as "no column";
  //   why_new=the empty-string rejection is new; seam=none;
  //   no_claim=which error the MCP SDK answers for a failed parse
  //   (InvalidParams) — only that the arguments are refused
  test('rejects an empty statusId while an omitted one stays valid', () => {
    // Act
    const emptyStatusId = addRepositoryToBoardInputSchema.safeParse({
      repo: 'laststance/gitbox',
      board: 'Work',
      statusId: '',
    })
    const omittedStatusId = addRepositoryToBoardInputSchema.safeParse({
      repo: 'laststance/gitbox',
      board: 'Work',
    })

    // Assert
    expect(emptyStatusId.success).toBe(false)
    expect(omittedStatusId.success).toBe(true)
  })
})

describe('add_repository_to_board error envelope', () => {
  const ONE_BOARD: QueryResult = {
    data: [{ id: 'board-1', name: 'Work' }],
    error: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('answers without the words of the database when the add fails there', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: ONE_BOARD, repocard: NO_CARDS })
    vi.mocked(addRepositoriesToBoardCore).mockRejectedValue(
      new Error('Failed to add cards: violates check constraint "a_check"', {
        cause: { code: '23514' },
      }),
    )
    const ctx = ctxWith(from)

    // Act
    const result = await runTool(ctx, 'add_repository_to_board', async () =>
      addRepositoryToBoard(ctx, { repo: 'laststance/drinkgo', board: 'work' }),
    )

    // Assert
    expect(result.isError).toBe(true)
    expect(result.content[0]!.text).not.toContain('a_check')
    expect(JSON.parse(result.content[0]!.text)).toMatchObject({
      ok: false,
      code: 'OPERATION_FAILED',
      error: 'The database refused the request',
    })
  })

  // Value: protects=refusals the core wrote for the caller still reach the agent verbatim — the message is the fix hint; fails_when=ActionUserError is flattened into the generic INTERNAL message; why_new=the ActionUserError carve-out is new; seam=none; no_claim=MCP transport
  test('answers OPERATION_FAILED verbatim when the core throws an ActionUserError', async () => {
    // Arrange
    const { from } = supabaseStub({ boards: ONE_BOARD, repocard: NO_CARDS })
    vi.mocked(addRepositoriesToBoardCore).mockRejectedValue(
      new ActionUserError(
        'Could not confirm the repository with GitHub. Try again.',
      ),
    )

    // Act
    const result = await addRepositoryToBoard(ctxWith(from), {
      repo: 'laststance/drinkgo',
      board: 'work',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'OPERATION_FAILED',
      error: 'Could not confirm the repository with GitHub. Try again.',
      hints: {
        hint: 'check the spelling, and try once more in case GitHub was busy; only public repositories can be added here, so the user adds a private one in GitBox, and the other tools work on its card then',
      },
    })
    expect(addRepositoriesToBoardCore).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        isPublicOnly: true,
        maxBackfillMs: 5_000,
      }),
    )
  })
})

describe('add_project_links', () => {
  /** The saved memory of laststance/gitbox: a note and one link. */
  const SAVED_MEMORY: StoredMemory = {
    ...GITBOX_MEMORY,
    links: [{ type: 'vercel', url: 'https://a.example.com' }],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(lookupRepoPlacements).mockResolvedValue([GITBOX_PLACEMENT])
  })

  test('merges links by url into the saved ones and keeps the note', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: SAVED_MEMORY,
    })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [
        // Same url as the saved link: kept once, with the saved type
        { type: 'duplicate-attempt', url: 'https://a.example.com' },
        { type: 'resend', url: 'https://b.example.com' },
        { type: 'resend', url: 'https://b.example.com' },
      ],
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      links: [
        { type: 'vercel', url: 'https://a.example.com' },
        { type: 'resend', url: 'https://b.example.com' },
      ],
    })
    expect(database.memory).toMatchObject({
      note: 'the note that must survive',
      links: [
        { type: 'vercel', url: 'https://a.example.com' },
        { type: 'resend', url: 'https://b.example.com' },
      ],
    })
  })

  test('writes nothing when every link is saved already', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: SAVED_MEMORY,
    })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
    })
    expect(database.writes).toBe(0)
  })

  test('saves the links of a repository nothing is saved for', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })
    expect(database.memory).toMatchObject({
      user_id: 'user-1',
      repo_owner: 'laststance',
      repo_name: 'gitbox',
      github_repo_id: 42,
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })
  })

  test('merges into the row another request creates first, and keeps its note', async () => {
    // Arrange: nothing is saved when the links are read, and a note save
    // creates the row before the insert
    const { supabase, database } = createV1PlanDatabase({
      memory: null,
      beforeWrite: (current) => {
        current.memory ??= {
          ...GITBOX_MEMORY,
          note: 'saved first',
          links: [{ type: 'slack', url: 'https://c.example.com' }],
        }
      },
    })

    // Act
    await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })

    // Assert
    expect(database.memory).toMatchObject({
      note: 'saved first',
      links: [
        { type: 'slack', url: 'https://c.example.com' },
        { type: 'resend', url: 'https://b.example.com' },
      ],
    })
  })

  test('merges again when a link is saved between the read and the write', async () => {
    // Arrange
    let isFirstWrite = true
    const { supabase, database } = createV1PlanDatabase({
      memory: SAVED_MEMORY,
      beforeWrite: (current) => {
        if (!isFirstWrite) return
        isFirstWrite = false
        current.memory = {
          ...SAVED_MEMORY,
          links: [
            { type: 'vercel', url: 'https://a.example.com' },
            { type: 'slack', url: 'https://c.example.com' },
          ],
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })

    // Assert
    expect(database.memory?.links).toEqual([
      { type: 'vercel', url: 'https://a.example.com' },
      { type: 'slack', url: 'https://c.example.com' },
      { type: 'resend', url: 'https://b.example.com' },
    ])
  })

  test('asks for the call again when other writes keep coming first', async () => {
    // Arrange: every write finds the row changed
    let otherWrites = 0
    const { supabase, database } = createV1PlanDatabase({
      memory: SAVED_MEMORY,
      beforeWrite: (current) => {
        otherWrites++
        current.memory = { ...SAVED_MEMORY, updated_at: `v${otherWrites}` }
      },
    })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CONFLICT' })
    expect(otherWrites).toBe(3)
    expect(database.writes).toBe(0)
  })

  test('moves the memory of a renamed repository off the name first', async () => {
    // Arrange: repository 7 was gitbox, and GitHub calls it gitbox-old now
    vi.mocked(lookupRepositoryByGitHubId).mockResolvedValue({
      outcome: 'confirmed',
      repository: {
        id: 7,
        owner: 'laststance',
        name: 'gitbox-old',
        visibility: 'public',
      },
    })
    const { supabase, database } = createV1PlanDatabase({
      memory: null,
      isNameTaken: true,
    })

    // Act
    const result = await addProjectLinks(
      { ...ctxOf(supabase), githubToken: 'fake-mcp-bearer' },
      {
        repo: 'laststance/gitbox',
        links: [{ type: 'resend', url: 'https://b.example.com' }],
      },
    )

    // Assert: GitHub was asked with the token of the server, which has no
    // cookie of a user
    expect(lookupRepositoryByGitHubId).toHaveBeenCalledWith(
      7,
      'fake-mcp-bearer',
    )
    expect(result).toMatchObject({ ok: true })
    expect(database.other).toMatchObject({ repo_name: 'gitbox-old' })
    expect(database.memory?.links).toEqual([
      { type: 'resend', url: 'https://b.example.com' },
    ])
  })

  test('gives a memory that stayed behind the name of its card, without asking GitHub', async () => {
    // Arrange: the card of repository 7 is gitbox-old already
    const { supabase, database } = createV1PlanDatabase({
      memory: null,
      isNameTaken: true,
      cardOfOther: 'gitbox-old',
    })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [{ type: 'resend', url: 'https://b.example.com' }],
    })

    // Assert
    expect(result).toMatchObject({ ok: true })
    expect(lookupRepositoryByGitHubId).not.toHaveBeenCalled()
    expect(database.other).toMatchObject({ repo_name: 'gitbox-old' })
  })

  test.each<{
    why: string
    answer: Awaited<ReturnType<typeof lookupRepositoryByGitHubId>>
  }>([
    { why: 'does not show it to this server', answer: { outcome: 'gone' } },
    { why: 'does not answer', answer: { outcome: 'unavailable' } },
    {
      why: 'calls it private, although the token of the server sees it',
      answer: {
        outcome: 'confirmed',
        repository: {
          id: 7,
          owner: 'laststance',
          name: 'gitbox-old',
          visibility: 'private',
        },
      },
    },
    {
      why: 'still gives it this name',
      answer: {
        outcome: 'confirmed',
        repository: {
          id: 7,
          owner: 'laststance',
          name: 'gitbox',
          visibility: 'public',
        },
      },
    },
  ])(
    'says how the user frees the name when GitHub $why, and not why it is taken',
    async ({ answer }) => {
      // Arrange
      vi.mocked(lookupRepositoryByGitHubId).mockResolvedValue(answer)
      const { supabase, database } = createV1PlanDatabase({
        memory: null,
        isNameTaken: true,
      })

      // Act
      const result = await addProjectLinks(
        { ...ctxOf(supabase), githubToken: 'fake-mcp-bearer' },
        {
          repo: 'laststance/gitbox',
          links: [{ type: 'resend', url: 'https://b.example.com' }],
        },
      )

      // Assert
      expect(result).toEqual({
        ok: false,
        code: 'OPERATION_FAILED',
        error: 'Memory belongs to another repository',
        hints: {
          hint: 'saving the note of this repository in GitBox can free its name: ask the user to do that once, then run the call again',
        },
      })
      expect(database.writes).toBe(0)
    },
  )

  // Value: protects=a repository on no board never gets a memory row written under it; fails_when=the write runs without a card; why_new=mirrors the projectinfo WITH-CHECK gate in code; seam=none; no_claim=hint rendering
  test('answers CARD_NOT_FOUND when the repository sits on no board', async () => {
    // Arrange
    vi.mocked(lookupRepoPlacements).mockResolvedValue([])
    const { from, insert } = supabaseStub({
      boards: { data: [], error: null },
      repocard: NO_CARDS,
    })

    // Act
    const result = await addProjectLinks(ctxWith(from), {
      repo: 'laststance/not-placed',
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CARD_NOT_FOUND' })
    expect(insert).not.toHaveBeenCalled()
  })

  // Value: protects=a link without a type is refused with the presets hint before any write; fails_when=an empty type reaches projectinfo; why_new=arg validation is new; seam=none; no_claim=which preset the caller should choose
  test('answers INVALID_LINK_TYPE for an empty link type', async () => {
    // Arrange
    const { from, insert } = supabaseStub({
      boards: { data: [], error: null },
      repocard: GITBOX_CARD,
    })

    // Act
    const result = await addProjectLinks(ctxWith(from), {
      repo: 'laststance/gitbox',
      links: [{ type: '  ', url: 'https://a.example.com' }],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'INVALID_LINK_TYPE' })
    expect(insert).not.toHaveBeenCalled()
  })

  test('names the link whose type the database cannot store', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await addProjectLinks(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      links: [
        { type: 'vercel', url: 'https://a.example.com' },
        { type: 'res\u0000end', url: 'https://b.example.com' },
      ],
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_LINK_TYPE',
      error:
        'links[1].type: It has a character that cannot be stored: U+0000, or half of a surrogate pair',
    })
    expect(database.writes).toBe(0)
  })

  // Value: protects=an empty url never lands in the memory — projectLinkUrlSchema accepts '' for its other callers, so the tool must refuse it first and name the offending entry; fails_when='' slips past the schema check into links; why_new=the pre-schema guard is new; seam=none; no_claim=whitespace urls (the schema handles them)
  test('answers INVALID_LINK_URL naming the entry for an empty url', async () => {
    // Arrange
    const { from, insert } = supabaseStub({
      boards: { data: [], error: null },
      repocard: GITBOX_CARD,
    })

    // Act
    const result = await addProjectLinks(ctxWith(from), {
      repo: 'laststance/gitbox',
      links: [
        { type: 'vercel', url: 'https://a.example.com' },
        { type: 'resend', url: '' },
      ],
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_LINK_URL',
      error: 'links[1] (type "resend"): "url" must not be empty',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  // Value: protects=a non-http(s) url is refused before any write; fails_when=projectLinkUrlSchema is skipped; why_new=arg validation is new; seam=none; no_claim=the schema's own rules (covered in validations tests)
  test('answers INVALID_LINK_URL for a url the schema refuses', async () => {
    // Arrange
    const { from, insert } = supabaseStub({
      boards: { data: [], error: null },
      repocard: GITBOX_CARD,
    })

    // Act
    const result = await addProjectLinks(ctxWith(from), {
      repo: 'laststance/gitbox',
      links: [{ type: 'vercel', url: 'javascript:alert(1)' }],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'INVALID_LINK_URL' })
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('list_link_presets', () => {
  test('names each type once: a type of the user that became a built-in one is left out', async () => {
    // Arrange: the owner made a type WebSite before Website was built in
    const query = {
      select: () => query,
      eq: () => query,
      order: async () => ({
        data: [
          {
            id: 'preset-1',
            value: 'unsplash',
            label: 'Unsplash',
            icon: 'Link',
          },
          { id: 'preset-2', value: 'website', label: 'WebSite', icon: 'Link' },
        ],
        error: null,
      }),
    }
    const supabase = {
      from: () => query,
    } as unknown as SupabaseClient<Database>

    // Act
    const result = await listLinkPresets({
      supabase,
      ownerId: 'user-1',
      clientId: 'agent-1',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      userPresets: [{ value: 'unsplash' }],
    })
    expect(result).toHaveProperty(
      'presets',
      expect.arrayContaining([
        expect.objectContaining({ value: 'website', label: 'Website' }),
      ]),
    )
  })
})

describe('append_project_note', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(lookupRepoPlacements).mockResolvedValue([GITBOX_PLACEMENT])
  })

  test('adds the text after the saved note and touches nothing else', async () => {
    // Arrange: a repository with links and a plan the owner approved
    const memory: StoredMemory = {
      ...GITBOX_MEMORY,
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
      v1_definition: 'A user can sort repositories on a board.',
      v1_steps: [{ text: 'pnpm test passes', done: true }],
      v1_approved_at: '2026-12-26T09:00:00+00:00',
    }
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const result = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'v1 is live.\r\nNext: the import.',
    })

    // Assert: "the note that must survive" has 26 characters, the text 28
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      appended: true,
      charactersLeft: 19946,
    })
    expect(database.memory).toEqual({
      ...memory,
      note: '[{"type":"p","children":[{"text":"the note that must survive"}]},{"type":"p","children":[{"text":"v1 is live."}]},{"type":"p","children":[{"text":"Next: the import."}]}]',
      updated_at: '2026-12-22T01:00:01+00:00',
    })
  })

  test('starts the note of a repository nothing is saved for', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'v1 is live.',
    })

    // Assert
    expect(result).toMatchObject({ ok: true, appended: true })
    expect(database.memory?.note).toBe(
      '[{"type":"p","children":[{"text":"v1 is live."}]}]',
    )
  })

  test('adds nothing the second time when a call is repeated', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })
    const args = { repo: 'laststance/gitbox', text: 'v1 is live.' }
    await appendProjectNote(ctxOf(supabase), args)

    // Act
    const repeated = await appendProjectNote(ctxOf(supabase), args)

    // Assert
    expect(repeated).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      appended: false,
      charactersLeft: 19989,
    })
    expect(database.writes).toBe(1)
  })

  test('adds the text after what the user saved between the read and the write', async () => {
    // Arrange
    let isFirstWrite = true
    const { supabase, database } = createV1PlanDatabase({
      memory: GITBOX_MEMORY,
      beforeWrite: (current) => {
        if (!isFirstWrite) return
        isFirstWrite = false
        current.memory = {
          ...GITBOX_MEMORY,
          note: 'the note the user just saved',
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'v1 is live.',
    })

    // Assert
    expect(JSON.parse(database.memory?.note ?? '')).toEqual([
      { type: 'p', children: [{ text: 'the note the user just saved' }] },
      { type: 'p', children: [{ text: 'v1 is live.' }] },
    ])
  })

  test('counts the characters of the lines and not the line breaks, as the editor does', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: `${'x'.repeat(10000)}\n${'y'.repeat(10000)}`,
    })

    // Assert
    expect(result).toMatchObject({ ok: true, charactersLeft: 0 })
  })

  test('fills a note up to its limit and says how much is left for a longer text', async () => {
    // Arrange: 19,990 characters are saved
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...GITBOX_MEMORY, note: 'x'.repeat(19990) },
    })

    // Act
    const tooLong = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'y'.repeat(11),
    })
    const writesAfterRefusal = database.writes
    const fits = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'y'.repeat(10),
    })

    // Assert
    expect(tooLong).toEqual({
      ok: false,
      code: 'NOTE_TOO_LONG',
      error: 'The note would be longer than 20000 characters',
      hints: { charactersLeft: 10 },
    })
    expect(writesAfterRefusal).toBe(0)
    expect(fits).toMatchObject({ ok: true, appended: true, charactersLeft: 0 })
  })

  test.each([
    { what: 'an empty text', text: ' \n ', reason: 'The text is empty' },
    {
      what: 'a character the database cannot store',
      text: 'v1\u0000',
      reason:
        'It has a character that cannot be stored: U+0000, or half of a surrogate pair',
    },
  ])('refuses $what and writes nothing', async ({ text, reason }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: GITBOX_MEMORY,
    })

    // Act
    const result = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text,
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_NOTE_TEXT',
      error: `text: ${reason}`,
    })
    expect(database.writes).toBe(0)
  })

  test('writes nothing past the rate limit', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      allowed: false,
      error: 'Too many project info requests. Please try again later.',
    })
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await appendProjectNote(ctxOf(supabase), {
      repo: 'laststance/gitbox',
      text: 'v1 is live.',
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'RATE_LIMITED' })
    expect(database.writes).toBe(0)
  })
})

describe('get_project_info', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(lookupRepoPlacements).mockResolvedValue([GITBOX_PLACEMENT])
  })

  // Value: protects=the read-back carries the saved note, comment and links of the repository; fails_when=the embed columns change unnoticed; why_new=the tool is new; seam=none; no_claim=card ownership (placement lookup holds it)
  test('answers the note, comment and links of the repository', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      repocard: GITBOX_CARD,
    })

    // Act
    const result = await getProjectInfo(ctxWith(from), {
      repo: 'laststance/gitbox',
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      boardId: 'board-1',
      boardName: 'Work',
      columnId: 'column-1',
      columnName: 'v1 作業中',
      cards: [
        {
          cardId: 'card-1',
          boardId: 'board-1',
          boardName: 'Work',
          columnId: 'column-1',
          columnName: 'v1 作業中',
        },
      ],
      note: 'the note that must survive',
      comment: '',
      links: [{ type: 'vercel', url: 'https://a.example.com' }],
      updatedAt: '2026-11-01T00:00:00Z',
      v1: null,
    })
  })

  test('answers where the repository is on each of its boards', async () => {
    // Arrange
    vi.mocked(lookupRepoPlacements).mockResolvedValue([
      GITBOX_PLACEMENT,
      {
        ...GITBOX_PLACEMENT,
        boardId: 'board-2',
        boardName: 'This Week',
        cardId: 'card-2',
      },
    ])
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      repocard: [
        GITBOX_CARD,
        {
          data: [
            {
              id: 'card-2',
              board: { id: 'board-2', name: 'This Week' },
              statuslist: { id: 'column-7', name: 'Doing' },
            },
          ],
          error: null,
        },
      ],
    })

    // Act
    const result = await getProjectInfo(ctxWith(from), {
      repo: 'laststance/gitbox',
    })

    // Assert: the fields beside the list describe the first card
    expect(result).toMatchObject({
      cardId: 'card-1',
      boardName: 'Work',
      cards: [
        { cardId: 'card-1', boardName: 'Work', columnName: 'v1 作業中' },
        { cardId: 'card-2', boardName: 'This Week', columnName: 'Doing' },
      ],
    })
  })

  test('answers the v1 plan with its state and what is left', async () => {
    // Arrange: an approved plan with one of two steps left
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      repocard: {
        data: {
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          github_repo_id: null,
          board: { id: 'board-1', name: 'Work' },
          statuslist: { id: 'column-1', name: 'v1 作業中' },
          projectinfo: {
            id: 'memory-1',
            note: null,
            comment: null,
            links: [],
            updated_at: '2026-12-26T09:00:00Z',
            v1_definition: 'A user can sort repositories on a board.',
            v1_steps: [
              { text: 'README.md shows the install command', done: true },
              { text: 'pnpm test passes', done: false },
            ],
            v1_proof_url: 'https://github.com/laststance/gitbox/actions/runs/1',
            v1_release_url: null,
            v1_approved_at: '2026-12-26T09:00:00+00:00',
            v1_done_at: null,
          },
        },
        error: null,
      },
    })

    // Act
    const result = await getProjectInfo(ctxWith(from), {
      repo: 'laststance/gitbox',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      v1: {
        definition: 'A user can sort repositories on a board.',
        steps: [
          { text: 'README.md shows the install command', done: true },
          { text: 'pnpm test passes', done: false },
        ],
        proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
        releaseUrl: null,
        approvedAt: '2026-12-26T09:00:00+00:00',
        doneAt: null,
        state: 'approved',
        stepsLeft: 1,
      },
    })
  })

  // Value: protects=get_project_info answers a board and a column that belong together; fails_when=the board comes from the placement lookup while the column comes from the later card read; why_new=a move that lands between the two reads (an unconfirmed move_card, whose hint sends the agent here) answered the old board with the new column; seam=none; no_claim=real timing of a concurrent move (stubbed reads)
  test('answers the board and the column of one read when the card moved to another board after the placement lookup', async () => {
    // Arrange: the placement lookup still saw the card on board "Work"; the
    // card read that follows finds it on board "Personal"
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      repocard: {
        data: {
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          github_repo_id: null,
          board: { id: 'board-2', name: 'Personal' },
          statuslist: { id: 'column-9', name: 'Inbox' },
          projectinfo: null,
        },
        error: null,
      },
    })

    // Act
    const result = await getProjectInfo(ctxWith(from), {
      repo: 'laststance/gitbox',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      cardId: 'card-1',
      boardId: 'board-2',
      boardName: 'Personal',
      columnId: 'column-9',
      columnName: 'Inbox',
    })
  })

  // Value: protects=project info of an unplaced repository is never fabricated; fails_when=the read proceeds on a missing card id; why_new=the tool is new; seam=none; no_claim=hint rendering
  test('answers CARD_NOT_FOUND for an unplaced repository', async () => {
    // Arrange
    vi.mocked(lookupRepoPlacements).mockResolvedValue([])
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      repocard: NO_CARDS,
    })

    // Act
    const result = await getProjectInfo(ctxWith(from), {
      repo: 'laststance/ghost',
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CARD_NOT_FOUND' })
  })
})

describe('move_card', () => {
  /** The columns of board "Work"; two of them share a name. */
  const COLUMNS: QueryResult = {
    data: [
      { id: 'column-1', name: 'v1 作業中' },
      { id: 'column-2', name: 'Done' },
      { id: 'column-3', name: 'Ideas' },
      { id: 'column-4', name: 'ideas' },
    ],
    error: null,
  }
  /** The card of laststance/gitbox sits in the first column. */
  const CARD_IN_FIRST_COLUMN: QueryResult = {
    data: { status_id: 'column-1' },
    error: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(moveCardToBoardCore).mockResolvedValue(undefined)
    vi.mocked(lookupRepoPlacements).mockResolvedValue([GITBOX_PLACEMENT])
  })

  test.each([
    { way: 'by its name, any letter case', column: 'DONE' },
    { way: 'by its id', column: 'column-2' },
  ])('moves the card to a column named $way', async ({ column }) => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })
    const ctx = ctxWith(from)

    // Act
    const result = await moveCard(ctx, { repo: 'laststance/gitbox', column })

    // Assert: on the card's own board, as the owner
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      moved: true,
      boardId: 'board-1',
      boardName: 'Work',
      columnId: 'column-2',
      columnName: 'Done',
    })
    expect(moveCardToBoardCore).toHaveBeenCalledWith({
      supabase: ctx.supabase,
      ownerId: 'user-1',
      cardId: 'card-1',
      targetBoardId: 'board-1',
      targetStatusId: 'column-2',
    })
  })

  describe('of a repository on several boards', () => {
    /** laststance/gitbox on "Work" and on "This Week", not on "Archive". */
    const ON_TWO_BOARDS = [
      GITBOX_PLACEMENT,
      {
        ...GITBOX_PLACEMENT,
        boardId: 'board-2',
        boardName: 'This Week',
        cardId: 'card-2',
      },
    ]
    const BOTH = [
      { cardId: 'card-1', boardId: 'board-1', boardName: 'Work' },
      { cardId: 'card-2', boardId: 'board-2', boardName: 'This Week' },
    ]
    const boards: QueryResult = {
      data: [
        { id: 'board-1', name: 'Work' },
        { id: 'board-2', name: 'This Week' },
        { id: 'board-3', name: 'Archive' },
      ],
      error: null,
    }
    const moveWith = async (args: { board?: string; from_board?: string }) => {
      const { from } = supabaseStub({
        boards,
        statuslist: COLUMNS,
        repocard: CARD_IN_FIRST_COLUMN,
      })
      return moveCard(ctxWith(from), {
        repo: 'laststance/gitbox',
        column: 'Done',
        ...args,
      })
    }

    beforeEach(() => {
      vi.mocked(lookupRepoPlacements).mockResolvedValue(ON_TWO_BOARDS)
    })

    // Value: protects=an agent never moves a card on a guess; fails_when=the first card is taken when nothing says which one is meant; why_new=a repository can be on several boards; seam=the move itself is a stand-in; no_claim=that the agent asks its user
    test.each([
      { name: 'no board is named', args: {} },
      { name: 'the board named has none of them', args: { board: 'Archive' } },
    ])('asks which card is meant when $name', async ({ args }) => {
      expect(await moveWith(args)).toEqual({
        ok: false,
        code: 'AMBIGUOUS_CARD',
        error:
          '"laststance/gitbox" is on several boards — name the one its card should leave as from_board',
        hints: { matches: BOTH },
      })
      expect(moveCardToBoardCore).not.toHaveBeenCalled()
    })

    // Value: protects=the card that is named is the one that moves; fails_when=from_board is not read, or the card of the target board is not the one meant; why_new=as above; seam=as above; no_claim=as above
    test.each([
      {
        name: 'from_board and the board to go to',
        args: { from_board: 'this week', board: 'Archive' },
        cardId: 'card-2',
        targetBoardId: 'board-3',
      },
      {
        name: 'from_board alone: inside that board',
        args: { from_board: 'board-2' },
        cardId: 'card-2',
        targetBoardId: 'board-2',
      },
      {
        name: 'a board that has one of them: the card there',
        args: { board: 'This Week' },
        cardId: 'card-2',
        targetBoardId: 'board-2',
      },
    ])('moves the card of $name', async ({ args, cardId, targetBoardId }) => {
      expect(await moveWith(args)).toMatchObject({ ok: true, cardId })
      expect(moveCardToBoardCore).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ cardId, targetBoardId }),
      )
    })

    test('says where the cards are when from_board has none', async () => {
      expect(await moveWith({ from_board: 'Archive' })).toEqual({
        ok: false,
        code: 'CARD_NOT_FOUND',
        error: 'No card for "laststance/gitbox" on board "Archive"',
        hints: { matches: BOTH },
      })
    })

    // Value: protects=an agent hears why nothing moved, in words it can hand on; fails_when=the refusal of the core is told as "Failed to move the card"; why_new=a board can have the repository already; seam=the core is a stand-in; no_claim=the refusal of the database, see several-boards-data-access.spec.ts
    test('says so when the board has the repository already', async () => {
      vi.mocked(moveCardToBoardCore).mockRejectedValue(
        new ActionUserError(
          'laststance/gitbox is already on board "This Week"',
        ),
      )
      expect(
        await moveWith({ from_board: 'Work', board: 'This Week' }),
      ).toMatchObject({
        ok: false,
        code: 'OPERATION_FAILED',
        error: 'laststance/gitbox is already on board "This Week"',
      })
    })
  })

  test('moves the card to another board when one is named', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: {
        data: [
          { id: 'board-1', name: 'Work' },
          { id: 'board-9', name: 'v1完成トリアージ' },
        ],
        error: null,
      },
      statuslist: {
        data: [{ id: 'column-9', name: 'v1 完成' }],
        error: null,
      },
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'v1 完成',
      board: 'v1完成トリアージ',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      moved: true,
      boardId: 'board-9',
      columnId: 'column-9',
    })
    expect(moveCardToBoardCore).toHaveBeenCalledWith(
      expect.objectContaining({
        targetBoardId: 'board-9',
        targetStatusId: 'column-9',
      }),
    )
  })

  test('leaves a card that already is in the column at its place, so a repeated call keeps the order of the owner', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'v1 作業中',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      moved: false,
      columnId: 'column-1',
    })
    expect(moveCardToBoardCore).not.toHaveBeenCalled()
  })

  // Value: protects=move_card counts against the boardCrud limit the Move dialog uses and moves nothing past it; fails_when=moveCard drops the limit check or asks another key; why_new=no test limited a tool of tools.ts; seam=none; no_claim=the limiter's window and counts (mocked limiter; unit only)
  test('refuses past the limit of board operations and moves nothing', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      allowed: false,
      error: 'Too many board requests. Please try again later.',
    })
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'Done',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many board requests. Please try again later.',
    })
    expect(checkRateLimit).toHaveBeenCalledWith('boardCrud', 'user-1')
    expect(moveCardToBoardCore).not.toHaveBeenCalled()
  })

  test('answers COLUMN_NOT_FOUND with the columns of the board', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: { data: [{ id: 'column-2', name: 'Done' }], error: null },
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'v1 完成',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'COLUMN_NOT_FOUND',
      error: 'No column named "v1 完成" on board "Work"',
      hints: { availableColumns: [{ id: 'column-2', name: 'Done' }] },
    })
    expect(moveCardToBoardCore).not.toHaveBeenCalled()
  })

  test('answers AMBIGUOUS_COLUMN with the columns that share the name', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'Ideas',
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'AMBIGUOUS_COLUMN',
      hints: {
        matches: [
          { id: 'column-3', name: 'Ideas' },
          { id: 'column-4', name: 'ideas' },
        ],
      },
    })
    expect(moveCardToBoardCore).not.toHaveBeenCalled()
  })

  test('answers BOARD_NOT_FOUND when the board does not exist', async () => {
    // Arrange
    const { from } = supabaseStub({
      boards: { data: [{ id: 'board-1', name: 'Work' }], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'Done',
      board: 'Missing',
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'BOARD_NOT_FOUND' })
    expect(moveCardToBoardCore).not.toHaveBeenCalled()
  })

  test('answers CARD_NOT_FOUND when the repository sits on no board', async () => {
    // Arrange
    vi.mocked(lookupRepoPlacements).mockResolvedValue([])
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: NO_CARDS,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/not-placed',
      column: 'Done',
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CARD_NOT_FOUND' })
  })

  test('tells the agent to look where the card is when the database gave no answer', async () => {
    // Arrange: the move may have happened
    vi.mocked(moveCardToBoardCore).mockRejectedValue(
      new ActionUserError(
        'Could not confirm that the card was moved.',
        'MOVE_UNCONFIRMED',
      ),
    )
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'Done',
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'OPERATION_FAILED',
      hints: { hint: expect.stringContaining('get_project_info') },
    })
  })

  test('promises no second try when the database refused the move', async () => {
    // Arrange
    vi.mocked(moveCardToBoardCore).mockRejectedValue(
      new Error('Failed to move card'),
    )
    const { from } = supabaseStub({
      boards: { data: [], error: null },
      statuslist: COLUMNS,
      repocard: CARD_IN_FIRST_COLUMN,
    })

    // Act
    const result = await moveCard(ctxWith(from), {
      repo: 'laststance/gitbox',
      column: 'Done',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'OPERATION_FAILED',
      error: 'Failed to move the card',
    })
  })
})

describe('every call of a tool', () => {
  const ctx = ctxWith(
    supabaseStub({
      boards: { data: [], error: null },
      repocard: { data: [], error: null },
    }).from,
  )

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(checkRateLimit).mockReturnValue({ allowed: true })
  })

  test('is recorded with the user, the agent and how it ended', async () => {
    // Act
    await runTool(ctx, 'list_boards', async () => ({ ok: true, boards: [] }))

    // Assert
    expect(Sentry.logger.info).toHaveBeenCalledWith(
      'security: mcp_tool_call',
      expect.objectContaining({
        tool: 'list_boards',
        userId: 'user-1',
        clientId: 'agent-1',
        ok: true,
      }),
    )
  })

  test('tells an agent not to repeat a call the database refused, without the reason, and reports the reason', async () => {
    // Arrange: the core wraps the error of the database
    const refused = new Error('Failed to save project info', {
      cause: {
        code: '22P05',
        message: 'unsupported Unicode escape sequence',
      },
    })

    // Act
    const result = await runTool(ctx, 'add_project_links', async () => {
      throw refused
    })

    // Assert
    expect(result.isError).toBe(true)
    expect(JSON.parse(result.content[0]!.text)).toEqual({
      ok: false,
      code: 'OPERATION_FAILED',
      error: 'The database refused the request',
      hints: {
        hint: 'the same call would be refused again: look at the arguments, and tell the user when they are right',
      },
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(refused, {
      tags: { action: 'mcp.add_project_links' },
    })
  })

  test.each([
    { what: 'an error without a database code', cause: undefined },
    { what: 'a request that got no answer', cause: { code: '' } },
    { what: 'a connection that broke', cause: { code: '08006' } },
    { what: 'a deadlock', cause: { code: '40P01' } },
  ])('asks for the call again after $what', async ({ cause }) => {
    // Act
    const result = await runTool(ctx, 'add_project_links', async () => {
      throw new Error('Failed to save project info', { cause })
    })

    // Assert
    expect(JSON.parse(result.content[0]!.text)).toEqual({
      ok: false,
      code: 'INTERNAL',
      error: 'The tool failed — run the call again',
    })
  })

  // Value: protects=an agent in a loop does not run the server for everybody;
  //   fails_when=a tool runs over the limit, or the limit is not the user's;
  //   why_new=reads had no limit while one owner called them; seam=none;
  //   no_claim=the count itself (rate-limit tests), and one server instance
  test('is refused over the limit of the user, before the tool runs', async () => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValue({
      allowed: false,
      error: 'Too many agent requests. Please try again later.',
    })
    const run = vi.fn()

    // Act
    const result = await runTool(ctx, 'list_boards', run)

    // Assert
    expect(checkRateLimit).toHaveBeenCalledWith('mcpCall', 'user-1')
    expect(run).not.toHaveBeenCalled()
    expect(result.isError).toBe(true)
    expect(JSON.parse(result.content[0]!.text)).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many agent requests. Please try again later.',
    })
  })
})
