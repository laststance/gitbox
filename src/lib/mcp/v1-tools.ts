/**
 * GitBox MCP tools for the v1 plan of a repository
 *
 * An agent drafts a plan with `set_v1_definition`, picks its next repository
 * from `list_v1_queue`, ticks steps with `check_v1_step` and closes the
 * repository with `mark_v1_done`. Approving a plan is the owner's act in the
 * app: no tool sets the approval, and none changes the text of an approved
 * plan.
 *
 * The rules live in `v1-plan-core.ts`. This file reads the arguments, words
 * the refusals and registers the tools. Like `tools.ts` it runs as the
 * user of the agent on the service-role client, so every query names that user.
 */

import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { toV1Plan } from '@/lib/actions/mappers'
import { ActionUserError } from '@/lib/actions/types'
import {
  checkV1StepCore,
  clearV1DraftCore,
  markV1DoneCore,
  writeV1DraftCore,
  type V1PlanChange,
  type V1PlanRefusal,
} from '@/lib/actions/v1-plan-core'
import {
  BOARD_OF_CARD_RELATION,
  COLUMN_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import type { V1Plan } from '@/lib/models/domain'
import { checkRateLimit } from '@/lib/rate-limit/check'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { readEveryRow } from '@/lib/utils/read-every-row'
import { readV1State, type V1State } from '@/lib/utils/read-v1-state'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'
import {
  V1_DEFINITION_MAX_LENGTH,
  V1_STEP_MAX_LENGTH,
  V1_STEPS_MAX,
  v1DefinitionSchema,
  v1LinkSchema,
  v1StepTextsSchema,
} from '@/lib/validations/project-info'

import { describeV1Plan } from './describe-v1-plan'
import { mcpError, nameTakenError, type McpErrorEnvelope } from './errors'
import {
  parseRepo,
  repoInput,
  requirePlacement,
  runTool,
  type McpToolContext,
  type McpToolResult,
} from './tools'

/** What `set_v1_definition` writes, trimmed and within the limits. */
const draftSchema = z.object({
  definition: v1DefinitionSchema,
  steps: v1StepTextsSchema.default([]),
  proofUrl: v1LinkSchema.nullable().default(null),
})

/** The sentence of each refusal, and what helps the agent go on. */
const REFUSALS: Record<
  V1PlanRefusal,
  { error: string; hints: (plan: V1Plan | null) => unknown }
> = {
  V1_PLAN_APPROVED: {
    error:
      'The owner approved this v1 plan, so no tool rewrites or clears it. The owner clears or edits it in the app before it can be drafted again',
    hints: (plan) => ({ v1: describeV1Plan(plan) }),
  },
  V1_NO_PLAN: {
    error: 'The repository has no v1 plan',
    hints: () => ({ hint: 'call set_v1_definition to write a draft' }),
  },
  V1_NOT_APPROVED: {
    error:
      'The v1 plan is a draft: work starts after the owner approved it in the app',
    hints: (plan) => ({ v1: describeV1Plan(plan) }),
  },
  V1_PLAN_CHANGED: {
    error:
      'The stored v1 plan is not the one you read: the owner approved another plan since',
    hints: (plan) => ({ v1: describeV1Plan(plan) }),
  },
  V1_STEP_NOT_FOUND: {
    error: 'No step of the v1 plan has that text',
    hints: (plan) => ({ steps: plan?.steps ?? [] }),
  },
  V1_ALREADY_DONE: {
    error: 'The v1 plan is done, so its steps stay as they are',
    hints: (plan) => ({ v1: describeV1Plan(plan) }),
  },
  V1_STEPS_LEFT: {
    error: 'The repository is not v1 yet: steps are left',
    hints: (plan) => ({ steps: plan?.steps.filter((step) => !step.done) }),
  },
}

/** Position of a state in `list_v1_queue`: closest to v1 first, done last. */
const QUEUE_ORDER: Record<Exclude<V1State, 'none'>, number> = {
  ready: 0,
  approved: 1,
  draft: 2,
  done: 3,
}

// ========================================
// Tool implementations (exported for tests)
// ========================================

/**
 * `set_v1_definition` — write or clear the draft of a repository's v1 plan.
 *
 * Replaces the whole draft: every step starts not done, and a call without
 * `proofUrl` removes the stored link. `definition: null` clears the draft and
 * takes nothing else. A plan the owner approved is refused.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.definition - The v1 definition, or `null` to clear.
 * @param args.steps - Texts of what is left, none by default.
 * @param args.proofUrl - CI run of the default branch; required without steps.
 * @returns `{ ok: true, repo, cardId, v1 }` with the stored plan, or the
 *   refusal envelope.
 * @example
 * // tools/call params: { name: 'set_v1_definition', arguments: { repo: 'laststance/gitbox', definition: 'A user can …', steps: ['README.md exists'] } }
 * await setV1Definition(ctx, { repo: 'laststance/gitbox', definition: 'A user can …', steps: ['README.md exists'] })
 */
export async function setV1Definition(
  ctx: McpToolContext,
  args: {
    repo: string
    definition: string | null
    steps?: string[]
    proofUrl?: string
  },
): Promise<McpToolResult> {
  if (args.definition === null) {
    if (args.steps !== undefined || args.proofUrl !== undefined) {
      return mcpError(
        'INVALID_V1_PLAN',
        'definition: null clears the draft and takes no steps and no proofUrl',
      )
    }
    return changePlan(ctx, args.repo, async (cardId) =>
      clearV1DraftCore(ctx.supabase, ctx.ownerId, cardId),
    )
  }

  const draft = draftSchema.safeParse({
    definition: args.definition,
    steps: args.steps,
    proofUrl: args.proofUrl,
  })
  if (!draft.success) return refuseInput(draft.error)
  if (draft.data.steps.length === 0 && draft.data.proofUrl === null) {
    return mcpError(
      'V1_PROOF_REQUIRED',
      'A v1 plan without steps needs proofUrl: the CI run that built and tested the default branch',
      {
        hint: 'without such a run the repository has a step left: CI builds and tests the default branch',
      },
    )
  }
  return changePlan(ctx, args.repo, async (cardId) =>
    writeV1DraftCore(
      ctx.supabase,
      ctx.ownerId,
      cardId,
      draft.data,
      ctx.githubToken,
    ),
  )
}

/**
 * `check_v1_step` — tick or untick a step of an approved v1 plan.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.approvedAt - The approval of the plan the agent read.
 * @param args.step - The text of the step.
 * @param args.done - Whether the step is done.
 * @returns `{ ok: true, repo, cardId, v1 }` with the stored plan, or the
 *   refusal envelope.
 * @example
 * await checkV1Step(ctx, { repo: 'laststance/gitbox', approvedAt: '2026-12-26T09:00:00+00:00', step: 'README.md exists', done: true })
 */
export async function checkV1Step(
  ctx: McpToolContext,
  args: { repo: string; approvedAt: string; step: string; done: boolean },
): Promise<McpToolResult> {
  return changePlan(ctx, args.repo, async (cardId) =>
    checkV1StepCore(ctx.supabase, ctx.ownerId, cardId, {
      approvedAt: args.approvedAt,
      // The texts are stored trimmed
      step: args.step.trim(),
      done: args.done,
    }),
  )
}

/**
 * `mark_v1_done` — close a repository whose plan has no step left.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.approvedAt - The approval of the plan the agent read.
 * @param args.releaseUrl - Link to the closing release.
 * @returns `{ ok: true, repo, cardId, v1 }` with the stored plan, or the
 *   refusal envelope.
 * @example
 * await markV1Done(ctx, { repo: 'laststance/gitbox', approvedAt: '2026-12-26T09:00:00+00:00', releaseUrl: 'https://github.com/laststance/gitbox/releases/tag/2026.12.28' })
 */
export async function markV1Done(
  ctx: McpToolContext,
  args: { repo: string; approvedAt: string; releaseUrl: string },
): Promise<McpToolResult> {
  const closing = z.object({ releaseUrl: v1LinkSchema }).safeParse(args)
  if (!closing.success) return refuseInput(closing.error)

  return changePlan(ctx, args.repo, async (cardId) =>
    markV1DoneCore(ctx.supabase, ctx.ownerId, cardId, {
      approvedAt: args.approvedAt,
      releaseUrl: closing.data.releaseUrl,
    }),
  )
}

/**
 * `list_v1_queue` — every repository that has a card and a v1 plan.
 *
 * The finishing agent takes its next repository from the top, the drafting
 * agent skips what is listed, and it answers which repository is closest to
 * v1.
 *
 * @param ctx - Per-request MCP context.
 * @returns `{ ok: true, queue }`: `ready` first, then `approved` with the
 *   fewest steps left, then `draft`, then `done`. A repository on several
 *   boards is listed once: `cards` holds the card of each, and the board and
 *   the column beside it are those of the first.
 * @example
 * // tools/call params: { name: 'list_v1_queue', arguments: {} }
 * await listV1Queue(ctx)
 */
export async function listV1Queue(ctx: McpToolContext): Promise<McpToolResult> {
  const cards = await readEveryRow((from, to) =>
    ctx.supabase
      .from('repocard')
      .select(
        `id, repo_owner, repo_name, ${BOARD_OF_CARD_RELATION}!inner(id, name, position), ${COLUMN_OF_CARD_RELATION}(id, name), projectinfo(${V1_PLAN_COLUMNS})`,
      )
      .eq('board.user_id', ctx.ownerId)
      .order('id', { ascending: true })
      .range(from, to),
  )

  const queue = groupByRepository(
    cards.toSorted(
      (first, second) => first.board.position - second.board.position,
    ),
  )
    .flatMap((cardsOfIt) => {
      const [card] = cardsOfIt
      const plan = toV1Plan(card.projectinfo)
      const state = readV1State(plan)
      if (!plan || state === 'none') return []
      return {
        repo: `${card.repo_owner}/${card.repo_name}`,
        boardId: card.board.id,
        boardName: card.board.name,
        columnId: card.statuslist.id,
        columnName: card.statuslist.name,
        cards: cardsOfIt.map((one) => ({
          cardId: one.id,
          boardId: one.board.id,
          boardName: one.board.name,
          columnId: one.statuslist.id,
          columnName: one.statuslist.name,
        })),
        state,
        stepsLeft: countV1StepsLeft(plan),
        definition: plan.definition,
      }
    })
    .sort(
      (first, second) =>
        QUEUE_ORDER[first.state] - QUEUE_ORDER[second.state] ||
        first.stepsLeft - second.stepsLeft ||
        first.repo.localeCompare(second.repo, 'en'),
    )

  return { ok: true, queue }
}

/**
 * Puts the cards of a repository together, each list with one card at least. By
 * name, as the tools find a repository: a name belongs to one of the user's.
 */
function groupByRepository<
  Card extends { repo_owner: string; repo_name: string },
>(cards: readonly Card[]): Array<[Card, ...Card[]]> {
  const groups = new Map<string, [Card, ...Card[]]>()
  for (const card of cards) {
    const identifier = toRepoIdentifier(card.repo_owner, card.repo_name)
    const group = groups.get(identifier)
    if (group) group.push(card)
    else groups.set(identifier, [card])
  }
  return [...groups.values()]
}

/** Names every argument a schema refused, so one more call can fix them all. */
function refuseInput(error: z.ZodError): McpErrorEnvelope {
  return mcpError(
    'INVALID_V1_PLAN',
    error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; '),
  )
}

/**
 * Runs one change of a plan for a repository the owner has a card of, and
 * words what became of it. The three tools that write a plan go through here.
 */
async function changePlan(
  ctx: McpToolContext,
  repo: string,
  change: (cardId: string) => Promise<V1PlanChange>,
): Promise<McpToolResult> {
  const rateLimit = checkRateLimit('projectInfo', ctx.ownerId)
  if (!rateLimit.allowed) {
    return mcpError(
      'RATE_LIMITED',
      rateLimit.error ?? 'Too many project info requests',
    )
  }

  const parsed = parseRepo(repo)
  if ('ok' in parsed) return parsed

  const found = await requirePlacement(ctx, parsed.owner, parsed.name)
  if (found.error) return found.error
  const { cardId } = found.placement

  let result: V1PlanChange
  try {
    result = await change(cardId)
  } catch (error) {
    // A refusal the core wrote for the caller. Anything else is an internal
    // failure: runTool answers it without the detail and logs it.
    if (!(error instanceof ActionUserError)) throw error
    if (error.errorCode === 'MEMORY_NAME_TAKEN') {
      return nameTakenError(error.message)
    }
    return mcpError(
      error.errorCode === 'CARD_NOT_FOUND'
        ? 'CARD_NOT_FOUND'
        : 'OPERATION_FAILED',
      error.message,
    )
  }

  if (result.outcome === 'conflict') {
    return mcpError(
      'CONFLICT',
      'The project info kept changing while the v1 plan was written — run the call again',
    )
  }
  if (result.outcome === 'refused') {
    const { error, hints } = REFUSALS[result.refusal]
    return mcpError(result.refusal, error, hints(result.plan))
  }
  return { ok: true, repo, cardId, v1: describeV1Plan(result.plan) }
}

// ========================================
// Registration
// ========================================

const approvedAtInput = z
  .string()
  .describe(
    'approvedAt of the v1 plan you read, exactly as get_project_info answered it. A plan the owner approved since is refused with V1_PLAN_CHANGED.',
  )

/** The `mark_v1_done` arguments. An agent never closes without a release. */
export const markV1DoneInputSchema = z.object({
  repo: repoInput,
  approvedAt: approvedAtInput,
  releaseUrl: z.string().describe('https link to the release that closes v1'),
})

/**
 * Register the tools for the v1 plan of a repository on an MCP server.
 *
 * Called once per request in `src/app/api/mcp/route.ts`, next to
 * {@link registerGitboxTools}.
 *
 * @param server - The fresh {@link McpServer} for this request.
 * @param ctx - Per-request MCP context (owner-scoped service client).
 * @example
 * registerV1Tools(server, mcpContext())
 */
export function registerV1Tools(server: McpServer, ctx: McpToolContext): void {
  server.registerTool(
    'list_v1_queue',
    {
      title: 'List v1 queue',
      description:
        'List every repository that has a card and a v1 plan, closest to v1 first: ready to release, then approved with the fewest steps left, then drafts, then done. A repository that is not listed has no plan yet.',
      inputSchema: z.object({}),
    },
    async () => runTool(ctx, 'list_v1_queue', async () => listV1Queue(ctx)),
  )

  server.registerTool(
    'set_v1_definition',
    {
      title: 'Set v1 definition',
      description: `Write the v1 plan of a repository as a draft, in place of the draft it has. definition is one sentence that says what a user can do when the repository is v1 (${V1_DEFINITION_MAX_LENGTH} characters at most). steps is what is left until then: ${V1_STEPS_MAX} at most, ${V1_STEP_MAX_LENGTH} characters each, each naming the command that passes or the file that exists when it is done. If v1 needs more steps, write a smaller definition. Without steps, proofUrl is required. definition: null clears the draft. The owner approves a draft in the app; an approved plan is refused with V1_PLAN_APPROVED.`,
      inputSchema: z.object({
        repo: repoInput,
        definition: z.string().nullable(),
        steps: z.array(z.string()).optional(),
        proofUrl: z
          .string()
          .optional()
          .describe(
            'https link to the CI run that built and tested the default branch',
          ),
      }),
    },
    async (args) =>
      runTool(ctx, 'set_v1_definition', async () => setV1Definition(ctx, args)),
  )

  server.registerTool(
    'check_v1_step',
    {
      title: 'Check v1 step',
      description:
        'Tick (done: true) or untick (done: false) a step of an approved v1 plan. step is the text of the step. Tick it only when its proof holds on the default branch. A draft and a done plan are refused.',
      inputSchema: z.object({
        repo: repoInput,
        approvedAt: approvedAtInput,
        step: z.string(),
        done: z.boolean(),
      }),
    },
    async (args) =>
      runTool(ctx, 'check_v1_step', async () => checkV1Step(ctx, args)),
  )

  server.registerTool(
    'mark_v1_done',
    {
      title: 'Mark v1 done',
      description:
        'Close a repository whose approved v1 plan has no step left, after its closing release exists. Steps that are left are refused with V1_STEPS_LEFT. A plan that is done already stays as it is.',
      inputSchema: markV1DoneInputSchema,
    },
    async (args) =>
      runTool(ctx, 'mark_v1_done', async () => markV1Done(ctx, args)),
  )
}
