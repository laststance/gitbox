/**
 * Unit Tests: GitBox MCP tools for the v1 plan
 *
 * What an agent reads back: the stored plan, or the refusal code with the
 * hints it corrects itself from. The rules behind the refusals are tested in
 * `v1-plan-core.test.ts`; the way through the real route and database is in
 * `e2e/logged-in/mcp-api.spec.ts`.
 *
 * @see src/lib/mcp/v1-tools.ts
 */

import type { McpServer } from '@modelcontextprotocol/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { lookupRepoPlacements } from '@/lib/actions/repo-card-duplicates'
import { lookupRepositoryByGitHubId } from '@/lib/github/verify-repository-identity'
import { registerGitboxTools, type McpToolContext } from '@/lib/mcp/tools'
import {
  checkV1Step,
  listV1Queue,
  markV1Done,
  markV1DoneInputSchema,
  registerV1Tools,
  setV1Definition,
} from '@/lib/mcp/v1-tools'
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

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

vi.mock('@/lib/github/verify-repository-identity', () => ({
  lookupRepositoryByGitHubId: vi.fn(),
}))

vi.mock('@/lib/actions/repo-card-duplicates', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  return { ...original, lookupRepoPlacements: vi.fn() }
})

const DRAFT: StoredMemory = {
  ...GITBOX_MEMORY,
  v1_definition: 'A user can sort repositories on a board.',
  v1_steps: [
    { text: 'README.md shows the install command', done: false },
    { text: 'pnpm test passes', done: false },
  ],
}

const APPROVED: StoredMemory = {
  ...DRAFT,
  v1_steps: [
    { text: 'README.md shows the install command', done: true },
    { text: 'pnpm test passes', done: false },
  ],
  v1_approved_at: '2026-12-26T09:00:00+00:00',
}

function contextWith(supabase: SupabaseClient<Database>): McpToolContext {
  return { supabase, ownerId: 'user-1', clientId: 'agent-1' }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(checkRateLimit).mockReturnValue({ allowed: true })
  vi.mocked(lookupRepoPlacements).mockResolvedValue([
    {
      identifier: 'laststance/gitbox',
      boardId: 'board-1',
      boardName: 'Work',
      cardId: 'card-1',
      githubRepoId: 42,
    },
  ])
})

describe('set_v1_definition', () => {
  test('stores a draft and answers the plan with its state and what is left', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: GITBOX_MEMORY })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: ' A user can share a board. ',
      steps: ['docs/sharing.md exists', 'pnpm test passes'],
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      v1: {
        definition: 'A user can share a board.',
        steps: [
          { text: 'docs/sharing.md exists', done: false },
          { text: 'pnpm test passes', done: false },
        ],
        proofUrl: null,
        releaseUrl: null,
        approvedAt: null,
        doneAt: null,
        state: 'draft',
        stepsLeft: 2,
      },
    })
  })

  test('clears a draft with definition: null', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: null,
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      repo: 'laststance/gitbox',
      cardId: 'card-1',
      v1: null,
    })
    expect(database.memory?.v1_definition).toBeNull()
  })

  test.each([
    { extra: 'steps', args: { steps: ['README.md exists'] } },
    { extra: 'an empty list of steps', args: { steps: [] } },
    { extra: 'a proof link', args: { proofUrl: 'https://example.com/run/1' } },
  ])(
    'refuses to clear a draft when the call also brings $extra',
    async ({ args }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

      // Act
      const result = await setV1Definition(contextWith(supabase), {
        repo: 'laststance/gitbox',
        definition: null,
        ...args,
      })

      // Assert
      expect(result).toMatchObject({ ok: false, code: 'INVALID_V1_PLAN' })
      expect(database.memory).toEqual(DRAFT)
    },
  )

  test('names every argument that is wrong, so one more call can fix them all', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'd'.repeat(281),
      steps: ['README.md exists', 's'.repeat(121)],
      proofUrl: 'http://example.com/run/1',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_V1_PLAN',
      error:
        'definition: The v1 definition must be 280 characters or less; ' +
        'steps.1: A step must be 120 characters or less; ' +
        'proofUrl: The link must be an https:// address',
    })
    expect(database.memory).toEqual(DRAFT)
  })

  test('refuses a plan with nothing left and no CI run that proves it', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can share a board.',
      steps: [],
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'V1_PROOF_REQUIRED',
      hints: { hint: expect.stringContaining('CI builds and tests') },
    })
    expect(database.memory).toEqual(DRAFT)
  })

  // Value: protects=a plan without steps is stored with the CI run that proves it, trimmed; fails_when=set_v1_definition drops or does not trim proofUrl, so every plan without steps is refused; why_new=only the refusal without a proof had a test; seam=none; no_claim=the table checks (fake database; v1-plan-data-access.spec.ts covers the table)
  test('stores a plan with nothing left together with the CI run that proves it', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: GITBOX_MEMORY,
    })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can sort repositories on a board.',
      proofUrl: ' https://github.com/laststance/gitbox/actions/runs/1 ',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      v1: {
        steps: [],
        proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
        state: 'draft',
        stepsLeft: 0,
      },
    })
    expect(database.memory?.v1_proof_url).toBe(
      'https://github.com/laststance/gitbox/actions/runs/1',
    )
  })

  // Value: protects=a proofUrl sent with steps is kept on the draft; fails_when=set_v1_definition stores the proof only for a plan without steps; why_new=no test stored a proof beside steps; seam=none; no_claim=the table checks (fake database)
  test('keeps the CI run sent with a plan that has steps', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: GITBOX_MEMORY,
    })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can sort repositories on a board.',
      steps: ['pnpm test passes'],
      proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      v1: {
        steps: [{ text: 'pnpm test passes', done: false }],
        proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
        stepsLeft: 1,
      },
    })
    expect(database.memory?.v1_proof_url).toBe(
      'https://github.com/laststance/gitbox/actions/runs/1',
    )
  })

  test('shows the plan the owner approved when it refuses to rewrite it', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists'],
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'V1_PLAN_APPROVED',
      hints: {
        v1: {
          definition: 'A user can sort repositories on a board.',
          approvedAt: '2026-12-26T09:00:00+00:00',
          state: 'approved',
          stepsLeft: 1,
        },
      },
    })
    expect(database.memory).toEqual(APPROVED)
  })

  test('asks for the call again when other writes keep coming first', async () => {
    // Arrange: every write finds the row changed
    let otherWrites = 0
    const { supabase } = createV1PlanDatabase({
      memory: DRAFT,
      beforeWrite: (database) => {
        otherWrites++
        database.memory = { ...DRAFT, updated_at: `version ${otherWrites}` }
      },
    })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists'],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CONFLICT' })
  })

  test('drafts for a repository whose name the memory of a renamed one still has', async () => {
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
    const result = await setV1Definition(
      { ...contextWith(supabase), githubToken: 'fake-mcp-bearer' },
      {
        repo: 'laststance/gitbox',
        definition: 'A user can share a board.',
        steps: ['docs/sharing.md exists'],
      },
    )

    // Assert
    expect(lookupRepositoryByGitHubId).toHaveBeenCalledWith(
      7,
      'fake-mcp-bearer',
    )
    expect(result).toMatchObject({ ok: true, v1: { state: 'draft' } })
    expect(database.other).toMatchObject({ repo_name: 'gitbox-old' })
    expect(database.memory?.v1_definition).toBe('A user can share a board.')
  })

  test('says how the user frees a name that stays taken', async () => {
    // Arrange
    vi.mocked(lookupRepositoryByGitHubId).mockResolvedValue({ outcome: 'gone' })
    const { supabase } = createV1PlanDatabase({
      memory: null,
      isNameTaken: true,
    })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists'],
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'OPERATION_FAILED',
      error: 'Memory belongs to another repository',
      hints: {
        hint: 'saving the note of this repository in GitBox can free its name: ask the user to do that once, then run the call again',
      },
    })
  })

  test('names every argument with a character the database cannot store', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/gitbox',
      definition: 'A user can\u0000 share a board.',
      steps: ['docs/sharing.md exists', 'half an emoji \ud83d'],
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_V1_PLAN',
      error:
        'definition: It has a character that cannot be stored: U+0000, or half of a surrogate pair; steps.1: It has a character that cannot be stored: U+0000, or half of a surrogate pair',
    })
    expect(database.writes).toBe(0)
  })

  test('drafts nothing for a repository that sits on no board', async () => {
    // Arrange
    vi.mocked(lookupRepoPlacements).mockResolvedValue([])
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'laststance/not-placed',
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists'],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'CARD_NOT_FOUND' })
    expect(database.memory).toBeNull()
  })

  test('refuses a repo that is not owner/name', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: null })

    // Act
    const result = await setV1Definition(contextWith(supabase), {
      repo: 'gitbox',
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists'],
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'INVALID_REPO' })
  })
})

describe('check_v1_step', () => {
  test('ticks the step an agent names, with spaces around it or not', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const result = await checkV1Step(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: ' pnpm test passes ',
      done: true,
    })

    // Assert
    expect(result).toMatchObject({
      ok: true,
      v1: {
        steps: [
          { text: 'README.md shows the install command', done: true },
          { text: 'pnpm test passes', done: true },
        ],
        state: 'ready',
        stepsLeft: 0,
      },
    })
  })

  test('lists the steps that exist when none has that text', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const result = await checkV1Step(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'Pnpm test passes',
      done: true,
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'V1_STEP_NOT_FOUND',
      hints: {
        steps: [
          { text: 'README.md shows the install command', done: true },
          { text: 'pnpm test passes', done: false },
        ],
      },
    })
  })

  test('shows the stored plan when the owner approved another one since', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act: the agent read an approval of the day before
    const result = await checkV1Step(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-25T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'V1_PLAN_CHANGED',
      hints: { v1: { approvedAt: '2026-12-26T09:00:00+00:00' } },
    })
    expect(database.memory).toEqual(APPROVED)
  })

  test('starts no work on a draft', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const result = await checkV1Step(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert
    expect(result).toMatchObject({ ok: false, code: 'V1_NOT_APPROVED' })
  })
})

describe('mark_v1_done', () => {
  test('closes a repository with its release', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: {
        ...APPROVED,
        v1_steps: [{ text: 'pnpm test passes', done: true }],
      },
    })

    // Act
    const result = await markV1Done(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(result).toMatchObject({ ok: true, v1: { state: 'done' } })
    expect(database.memory?.v1_release_url).toBe(
      'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    )
  })

  test('lists only the steps that are left when it refuses', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const result = await markV1Done(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      code: 'V1_STEPS_LEFT',
      hints: { steps: [{ text: 'pnpm test passes', done: false }] },
    })
    expect(database.memory?.v1_done_at).toBeNull()
  })

  test('refuses a release link that is not https', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...APPROVED, v1_steps: [] },
    })

    // Act
    const result = await markV1Done(contextWith(supabase), {
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl: 'v1.0.0',
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      code: 'INVALID_V1_PLAN',
      error: 'releaseUrl: The link must be an https:// address',
    })
    expect(database.memory?.v1_done_at).toBeNull()
  })

  test('takes no call without a release', () => {
    const parsed = markV1DoneInputSchema.safeParse({
      repo: 'laststance/gitbox',
      approvedAt: '2026-12-26T09:00:00+00:00',
    })
    expect(parsed.success).toBe(false)
  })
})

describe('the tools that write a plan', () => {
  test.each([
    {
      tool: 'set_v1_definition',
      call: async (ctx: McpToolContext) =>
        setV1Definition(ctx, {
          repo: 'laststance/gitbox',
          definition: 'A user can share a board.',
          steps: ['docs/sharing.md exists'],
        }),
    },
    {
      tool: 'check_v1_step',
      call: async (ctx: McpToolContext) =>
        checkV1Step(ctx, {
          repo: 'laststance/gitbox',
          approvedAt: '2026-12-26T09:00:00+00:00',
          step: 'pnpm test passes',
          done: true,
        }),
    },
    {
      tool: 'mark_v1_done',
      call: async (ctx: McpToolContext) =>
        markV1Done(ctx, {
          repo: 'laststance/gitbox',
          approvedAt: '2026-12-26T09:00:00+00:00',
          releaseUrl: 'https://example.com/releases/1',
        }),
    },
  ])('$tool writes nothing past the rate limit', async ({ call }) => {
    // Arrange
    vi.mocked(checkRateLimit).mockReturnValue({
      allowed: false,
      error: 'Too many project info requests. Please try again later.',
    })
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const result = await call(contextWith(supabase))

    // Assert: the limit is the one of notes, links and comments
    expect(result).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many project info requests. Please try again later.',
    })
    expect(checkRateLimit).toHaveBeenCalledWith('projectInfo', 'user-1')
    expect(database.writes).toBe(0)
  })

  test('approving stays with the owner: no tool of the endpoint approves a draft', async () => {
    // Arrange: every registered tool, with a call that would write
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })
    const tools = new Map<string, (args: unknown) => Promise<unknown>>()
    const server = {
      registerTool: (
        name: string,
        _config: unknown,
        run: (args: unknown) => Promise<unknown>,
      ) => tools.set(name, run),
    } as unknown as McpServer
    registerGitboxTools(server, contextWith(supabase))
    registerV1Tools(server, contextWith(supabase))
    const repo = 'laststance/gitbox'
    const approvedAt = '2026-12-26T09:00:00+00:00'
    const calls: Record<string, unknown> = {
      list_boards: {},
      list_columns: { board: 'Work' },
      list_repo_placements: {},
      list_link_presets: {},
      get_project_info: { repo },
      add_repository_to_board: { repo, board: 'Work' },
      add_project_links: {
        repo,
        links: [{ type: 'docs', url: 'https://example.com' }],
      },
      append_project_note: { repo, text: 'v1 is live.' },
      move_card: { repo, column: 'Done' },
      list_v1_queue: {},
      check_v1_step: { repo, approvedAt, step: 'pnpm test passes', done: true },
      mark_v1_done: { repo, approvedAt, releaseUrl: 'https://example.com/1' },
      set_v1_definition: {
        repo,
        definition: 'A user can share a board.',
        steps: ['docs/sharing.md exists'],
      },
    }
    // A new tool has to be added to the calls above
    expect([...tools.keys()].sort()).toEqual(Object.keys(calls).sort())

    // Act
    for (const [name, run] of tools) await run(calls[name])

    // Assert: the new draft is stored, and it still waits for the owner
    expect(database.memory).toMatchObject({
      v1_definition: 'A user can share a board.',
      v1_approved_at: null,
    })
  })
})

describe('list_v1_queue', () => {
  /** One card as the query answers it, with the plan of its repository. */
  const cardOf = (repoName: string, plan: Partial<StoredMemory> | null) => ({
    id: `card-${repoName}`,
    repo_owner: 'laststance',
    repo_name: repoName,
    board: { id: 'board-1', name: 'v1完成トリアージ', position: 1 },
    statuslist: { id: 'column-1', name: 'v1 作業中' },
    projectinfo: plan && { ...GITBOX_MEMORY, ...plan },
  })

  test('lists the repository closest to v1 first, done ones last, and leaves out those without a plan', async () => {
    // Arrange: the database answers in the order of the card ids
    const approvedAt = '2026-12-26T09:00:00+00:00'
    const cards = [
      cardOf('never-drafted', null),
      cardOf('only-a-note', {}),
      cardOf('finished', {
        v1_definition: 'finished',
        v1_approved_at: approvedAt,
        v1_done_at: '2026-12-28T09:00:00+00:00',
      }),
      cardOf('drafted', {
        v1_definition: 'drafted',
        v1_steps: [{ text: 'a', done: false }],
      }),
      cardOf('two-left', {
        v1_definition: 'two left',
        v1_steps: [
          { text: 'a', done: false },
          { text: 'b', done: false },
          { text: 'c', done: true },
        ],
        v1_approved_at: approvedAt,
      }),
      cardOf('one-left', {
        v1_definition: 'one left',
        v1_steps: [
          { text: 'a', done: false },
          { text: 'b', done: true },
        ],
        v1_approved_at: approvedAt,
      }),
      cardOf('releasable', {
        v1_definition: 'releasable',
        v1_steps: [{ text: 'a', done: true }],
        v1_approved_at: approvedAt,
      }),
    ]
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: async () => ({ data: cards, error: null }),
    }
    const supabase = {
      from: () => query,
    } as unknown as SupabaseClient<Database>

    // Act
    const result = await listV1Queue(contextWith(supabase))

    // Assert
    expect(result).toMatchObject({
      ok: true,
      queue: [
        { repo: 'laststance/releasable', state: 'ready', stepsLeft: 0 },
        { repo: 'laststance/one-left', state: 'approved', stepsLeft: 1 },
        { repo: 'laststance/two-left', state: 'approved', stepsLeft: 2 },
        { repo: 'laststance/drafted', state: 'draft', stepsLeft: 1 },
        { repo: 'laststance/finished', state: 'done', stepsLeft: 0 },
      ],
    })
    expect(result).toHaveProperty('queue.0', {
      repo: 'laststance/releasable',
      boardId: 'board-1',
      boardName: 'v1完成トリアージ',
      columnId: 'column-1',
      columnName: 'v1 作業中',
      cards: [
        {
          cardId: 'card-releasable',
          boardId: 'board-1',
          boardName: 'v1完成トリアージ',
          columnId: 'column-1',
          columnName: 'v1 作業中',
        },
      ],
      state: 'ready',
      stepsLeft: 0,
      definition: 'releasable',
    })
  })

  // Value: protects=an agent works on a repository once, and knows every board it is on; fails_when=a repository on two boards is two entries, or the second board is left out; why_new=a repository can be on several boards; seam=the database is a stand-in; no_claim=none beyond protects
  test('lists a repository on two boards once, with both cards', async () => {
    // Arrange: the board that comes first on /boards has the card read last
    const plan = {
      v1_definition: 'on two boards',
      v1_steps: [{ text: 'a', done: false }],
    }
    const onWork = cardOf('nsx', plan)
    const onThisWeek = {
      ...cardOf('nsx', plan),
      id: 'card-this-week',
      board: { id: 'board-2', name: 'This Week', position: 0 },
      statuslist: { id: 'column-2', name: 'Doing' },
    }

    // Act
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: async () => ({ data: [onWork, onThisWeek], error: null }),
    }
    const result = await listV1Queue(
      contextWith({ from: () => query } as unknown as SupabaseClient<Database>),
    )

    // Assert
    expect(result).toMatchObject({
      queue: [
        {
          repo: 'laststance/nsx',
          boardName: 'This Week',
          columnName: 'Doing',
          cards: [
            { cardId: 'card-this-week', boardName: 'This Week' },
            { cardId: 'card-nsx', boardName: 'v1完成トリアージ' },
          ],
        },
      ],
    })
    expect(result).toHaveProperty('queue.length', 1)
  })
})
