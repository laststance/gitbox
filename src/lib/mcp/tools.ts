/**
 * GitBox MCP tools
 *
 * The tools of `/api/mcp` for boards, cards and project memory, run as the
 * user who let the agent connect, on the service-role client. RLS
 * does not apply to that client, so every query re-applies the owner filter
 * in code — the same invariants the server actions enforce. The tools for the
 * v1 plan of a repository are in `v1-tools.ts`.
 *
 * Write tools reuse the action cores and invariants
 * ({@link addRepositoriesToBoardCore}, {@link moveCardToBoardCore}, the
 * version-checked `projectinfo` merge) rather than duplicating action logic,
 * so the MCP path cannot drift from what the UI does.
 */

import type { McpServer } from '@modelcontextprotocol/server'
import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { toV1Plan } from '@/lib/actions/mappers'
import {
  MEMORY_WRITE_MAX_ATTEMPTS,
  normalizeLinks,
  updateMemoryIfUnchanged,
  type MemoryVersion,
  type ProjectLink,
} from '@/lib/actions/project-info-core'
import {
  isUniqueViolation,
  lookupRepoPlacements,
  type BoardPlacement,
} from '@/lib/actions/repo-card-duplicates'
import {
  addRepositoriesToBoardCore,
  moveCardToBoardCore,
} from '@/lib/actions/repo-cards-core'
import { ActionUserError } from '@/lib/actions/types'
import {
  BOARD_OF_CARD_RELATION,
  COLUMN_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import { LINK_TYPE_PRESETS } from '@/lib/constants/link-presets'
import { GITHUB_NAME_SEGMENT } from '@/lib/constants/regex'
import { REPOSITORY_UNCONFIRMED_MESSAGE } from '@/lib/constants/repository-identity'
import type { V1Plan } from '@/lib/models/domain'
import { checkRateLimit } from '@/lib/rate-limit/check'
import { logSecurityEvent } from '@/lib/security-events'
import type { Database } from '@/lib/supabase/types'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'
import { projectLinkUrlSchema } from '@/lib/validations/project-info'

import { describeV1Plan } from './describe-v1-plan'
import { mcpError, type McpErrorEnvelope } from './errors'

/**
 * What a tool call needs beyond the MCP request itself.
 *
 * Built once per authenticated request in `src/app/api/mcp/route.ts`.
 */
export interface McpToolContext {
  /** Service-role client — the owner filter below is applied in code. */
  supabase: SupabaseClient<Database>
  /** The user who let the agent connect: every read and write is theirs. */
  ownerId: string
  /** The agent, as Supabase Auth registered it. For the audit trail. */
  clientId: string
  /**
   * `GITBOX_MCP_GITHUB_TOKEN`: bearer for GitHub verification calls.
   * Always set when the context comes from the route — the endpoint
   * refuses to serve without it, so the cookie fallback never runs.
   */
  githubToken?: string
}

/** The payload a tool answers: `{ ok: true, ... }` or the error envelope. */
export type McpToolResult =
  ({ ok: true } & Record<string, unknown>) | McpErrorEnvelope

interface BoardRow {
  id: string
  name: string
}

/**
 * The rows a name-or-id query means: the one with that exact id, else every
 * row with that name in any letter case.
 *
 * An exact id wins over any name: a row may legitimately be named like
 * another row's UUID, and its own id still has to select it. Shared by
 * {@link resolveBoard} and `move_card`, so boards and columns are found by
 * the same rule.
 *
 * @param rows - The boards of the owner, or the columns of one board.
 * @param query - Name (any case) or id.
 * @returns No row, the one that is meant, or every row that shares the name.
 * @example
 * matchNameOrId([{ id: '1', name: 'Work' }], 'work') // => [{ id: '1', name: 'Work' }]
 */
function matchNameOrId<Row extends { id: string; name: string }>(
  rows: Row[],
  query: string,
): Row[] {
  const wanted = query.trim()
  const byId = rows.find((row) => row.id === wanted)
  if (byId) return [byId]
  return rows.filter((row) => row.name.toLowerCase() === wanted.toLowerCase())
}

/**
 * Find the one board of the owner a name-or-id query means.
 *
 * The owner's whole board list is loaded once — boards are few — so
 * `availableBoards` comes for free on a miss.
 *
 * Called through {@link requireBoard}. Never picks silently between
 * same-named boards: `ambiguous` returns the candidates.
 *
 * @param supabase - Service-role client.
 * @param ownerId - The user the boards must belong to.
 * @param boardQuery - Board name (any case) or id.
 * @returns `resolved` with the board, `notFound` with every board of the
 *   owner, `ambiguous` with the matching boards, or `error` on read failure.
 * @example
 * const found = await resolveBoard(supabase, ownerId, 'laststance')
 * // => { status: 'resolved', board: { id: '…', name: 'Laststance' } }
 */
export async function resolveBoard(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  boardQuery: string,
): Promise<
  | { status: 'resolved'; board: BoardRow }
  | { status: 'notFound'; availableBoards: BoardRow[] }
  | { status: 'ambiguous'; matches: BoardRow[] }
  | { status: 'error' }
> {
  const { data: boards, error } = await supabase
    .from('board')
    .select('id, name')
    .eq('user_id', ownerId)
    .order('position', { ascending: true })

  if (error || !boards) return { status: 'error' }

  const matches = matchNameOrId(boards, boardQuery)
  const [board] = matches
  if (!board) return { status: 'notFound', availableBoards: boards }
  if (matches.length > 1) return { status: 'ambiguous', matches }
  return { status: 'resolved', board }
}

/**
 * Merge new links into existing ones, deduplicated by `url`.
 *
 * First occurrence wins: a link already saved keeps its `type`, and the new
 * list dedupes against itself. `add_project_links` never sends the note on
 * an existing row so a concurrent note edit survives — same spirit for
 * links.
 *
 * @param existing - Links already on the repository's memory.
 * @param added - Links the caller wants to add.
 * @returns `existing` plus the new links whose url was not there.
 * @example
 * mergeLinksByUrl([{ type: 'vercel', url: 'https://x' }], [{ type: 'resend', url: 'https://x' }, { type: 'resend', url: 'https://y' }])
 * // => [{ type: 'vercel', url: 'https://x' }, { type: 'resend', url: 'https://y' }]
 */
export function mergeLinksByUrl(
  existing: readonly ProjectLink[],
  added: readonly { type: string; url: string }[],
): ProjectLink[] {
  const merged = [...existing]
  const seenUrls = new Set(existing.map((link) => link.url))
  for (const link of added) {
    if (seenUrls.has(link.url)) continue
    seenUrls.add(link.url)
    merged.push({ type: link.type, url: link.url })
  }
  return merged
}

/**
 * Splits the `repo` argument of a tool.
 *
 * @param repo - What the agent sent, meant to be `owner/name`.
 * @returns The two parts, or the INVALID_REPO envelope.
 * @example
 * parseRepo('laststance/gitbox') // => { owner: 'laststance', name: 'gitbox' }
 */
export function parseRepo(
  repo: string,
): { owner: string; name: string } | McpErrorEnvelope {
  const parts = repo.split('/')
  const [owner, name] = parts
  if (
    parts.length !== 2 ||
    !owner ||
    !name ||
    !GITHUB_NAME_SEGMENT.test(owner) ||
    !GITHUB_NAME_SEGMENT.test(name)
  ) {
    return mcpError(
      'INVALID_REPO',
      `repo must be "owner/name" (e.g. "laststance/gitbox"), got "${repo}"`,
    )
  }
  return { owner, name }
}

/** Find the board a tool was asked for, or the envelope that says why not. */
async function requireBoard(
  ctx: McpToolContext,
  boardQuery: string,
): Promise<
  | { board: BoardRow; error?: undefined }
  | { board?: undefined; error: McpErrorEnvelope }
> {
  const resolved = await resolveBoard(ctx.supabase, ctx.ownerId, boardQuery)
  if (resolved.status === 'error') {
    return { error: mcpError('INTERNAL', 'Failed to list boards') }
  }
  if (resolved.status === 'notFound') {
    return {
      error: mcpError('BOARD_NOT_FOUND', `No board named "${boardQuery}"`, {
        availableBoards: resolved.availableBoards,
      }),
    }
  }
  if (resolved.status === 'ambiguous') {
    return {
      error: mcpError(
        'AMBIGUOUS_BOARD',
        `Several boards match "${boardQuery}" — pass the board id instead`,
        { matches: resolved.matches },
      ),
    }
  }
  return { board: resolved.board }
}

/** Find the owner's placement of `owner/name`, or the CARD_NOT_FOUND envelope. */
export async function requirePlacement(
  ctx: McpToolContext,
  owner: string,
  name: string,
): Promise<
  | { placement: BoardPlacement; error?: undefined }
  | { placement?: undefined; error: McpErrorEnvelope }
> {
  const placements = await lookupRepoPlacements(ctx.supabase, ctx.ownerId)
  const placement = placements.find(
    (entry) => entry.identifier === toRepoIdentifier(owner, name),
  )
  if (!placement) {
    return {
      error: mcpError(
        'CARD_NOT_FOUND',
        `No card for "${owner}/${name}" on any board`,
        {
          hint: 'call list_repo_placements to see which repositories are placed',
        },
      ),
    }
  }
  return { placement }
}

/**
 * The project-info row a card embeds through `projectinfo(repocard)`, and
 * where the card sits.
 *
 * The board and the column come from this one read of the card, so they
 * belong together even when the card moves to another board meanwhile.
 */
async function readCardProjectInfo(
  ctx: McpToolContext,
  cardId: string,
): Promise<
  | {
      repository: {
        repo_owner: string
        repo_name: string
        github_repo_id?: number | null
      }
      /** The memory row's id — `null` while nothing is saved. */
      memoryId: string | null
      note: string
      comment: string
      links: ProjectLink[]
      updatedAt: string | null
      v1: V1Plan | null
      /** The board the card sits on. */
      board: { id: string; name: string }
      /** The column the card sits in, on that board. */
      column: { id: string; name: string }
    }
  | McpErrorEnvelope
> {
  // The computed relationship (issue #216) resolves the repository's memory
  // row — the note outlives the card, so it is read through the card, not
  // by name.
  const { data: card, error } = await ctx.supabase
    .from('repocard')
    .select(
      `repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}(id, name), ${COLUMN_OF_CARD_RELATION}(id, name), projectinfo(id, note, comment, links, updated_at, ${V1_PLAN_COLUMNS})`,
    )
    .eq('id', cardId)
    .single()

  if (error || !card) {
    return mcpError('INTERNAL', 'Failed to read project info')
  }

  const projectInfo = card.projectinfo

  return {
    repository: {
      repo_owner: card.repo_owner,
      repo_name: card.repo_name,
      github_repo_id: card.github_repo_id,
    },
    memoryId: projectInfo?.id ?? null,
    note: projectInfo?.note || '',
    comment: projectInfo?.comment || '',
    links: normalizeLinks(projectInfo?.links),
    updatedAt: projectInfo?.updated_at ?? null,
    v1: toV1Plan(projectInfo),
    board: card.board,
    column: card.statuslist,
  }
}

// ========================================
// Tool implementations (exported for tests)
// ========================================

/**
 * `list_boards` — every board of the user.
 *
 * @param ctx - Per-request MCP context.
 * @returns `{ ok: true, boards }`.
 * @example
 * // tools/call params: { name: 'list_boards', arguments: {} }
 * await listBoards(ctx)
 */
export async function listBoards(ctx: McpToolContext): Promise<McpToolResult> {
  const { data, error } = await ctx.supabase
    .from('board')
    .select('id, name, position, is_favorite')
    .eq('user_id', ctx.ownerId)
    .order('position', { ascending: true })

  if (error) return mcpError('INTERNAL', 'Failed to list boards')
  return { ok: true, boards: data ?? [] }
}

/**
 * `list_columns` — the `statuslist` rows of one board, in display order.
 *
 * @param ctx - Per-request MCP context.
 * @param args.board - Board name (any case) or id.
 * @returns `{ ok: true, columns }` or the board-resolution envelope.
 * @example
 * // tools/call params: { name: 'list_columns', arguments: { board: 'Laststance' } }
 * await listColumns(ctx, { board: 'Laststance' })
 */
export async function listColumns(
  ctx: McpToolContext,
  args: { board: string },
): Promise<McpToolResult> {
  const { board, error: boardError } = await requireBoard(ctx, args.board)
  if (boardError) return boardError

  const { data: columns, error } = await ctx.supabase
    .from('statuslist')
    .select('id, name, color, grid_row, grid_col')
    .eq('board_id', board.id)
    .order('grid_row', { ascending: true })
    .order('grid_col', { ascending: true })

  if (error) return mcpError('INTERNAL', 'Failed to list columns')
  return { ok: true, board, columns: columns ?? [] }
}

/**
 * `list_repo_placements` — which board holds each of the owner's repositories.
 *
 * @param ctx - Per-request MCP context.
 * @returns `{ ok: true, placements }`.
 * @example
 * // tools/call params: { name: 'list_repo_placements', arguments: {} }
 * await listRepoPlacements(ctx)
 */
export async function listRepoPlacements(
  ctx: McpToolContext,
): Promise<McpToolResult> {
  const placements = await lookupRepoPlacements(ctx.supabase, ctx.ownerId)
  return {
    ok: true,
    placements: placements.map((placement) => ({
      repo: placement.identifier,
      boardId: placement.boardId,
      boardName: placement.boardName,
      cardId: placement.cardId,
      githubRepoId: placement.githubRepoId ?? null,
    })),
  }
}

/**
 * `list_link_presets` — the 55 built-in link types plus the user's presets.
 *
 * @param ctx - Per-request MCP context.
 * @returns `{ ok: true, presets, userPresets }`.
 * @example
 * // tools/call params: { name: 'list_link_presets', arguments: {} }
 * await listLinkPresets(ctx)
 */
export async function listLinkPresets(
  ctx: McpToolContext,
): Promise<McpToolResult> {
  const { data: userPresets, error } = await ctx.supabase
    .from('user_link_presets')
    .select('id, value, label, icon')
    .eq('user_id', ctx.ownerId)
    .order('label', { ascending: true })

  if (error) return mcpError('INTERNAL', 'Failed to list link presets')
  return {
    ok: true,
    presets: LINK_TYPE_PRESETS,
    userPresets: userPresets ?? [],
  }
}

/**
 * `get_project_info` — what is saved for a repository (note, comment, links
 * and v1 plan) and where its card sits.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @returns `{ ok: true, repo, cardId, boardId, boardName, columnId,
 *   columnName, note, comment, links, updatedAt, v1 }` or CARD_NOT_FOUND when
 *   the repository sits on no board. `v1` is `null` without a plan, else what
 *   {@link describeV1Plan} answers.
 * @example
 * // tools/call params: { name: 'get_project_info', arguments: { repo: 'laststance/gitbox' } }
 * await getProjectInfo(ctx, { repo: 'laststance/gitbox' })
 */
export async function getProjectInfo(
  ctx: McpToolContext,
  args: { repo: string },
): Promise<McpToolResult> {
  const parsed = parseRepo(args.repo)
  if ('ok' in parsed) return parsed

  const found = await requirePlacement(ctx, parsed.owner, parsed.name)
  if (found.error) return found.error

  const info = await readCardProjectInfo(ctx, found.placement.cardId)
  if ('ok' in info) return info

  return {
    ok: true,
    repo: args.repo,
    cardId: found.placement.cardId,
    // Board and column of one read: a move between the placement lookup and
    // that read must not answer the old board with the new column
    boardId: info.board.id,
    boardName: info.board.name,
    columnId: info.column.id,
    columnName: info.column.name,
    note: info.note,
    comment: info.comment,
    links: info.links,
    updatedAt: info.updatedAt,
    v1: describeV1Plan(info.v1),
  }
}

/**
 * `move_card` — put a repository's card at the end of a column.
 *
 * On the card's own board, or on the one `board` names. The move is
 * {@link moveCardToBoardCore}, the one the Move to Another Board dialog runs.
 * A card that already is in the column stays where it is: the database
 * function always takes the last place, so a repeated call would undo the
 * order the owner gave the column since.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.column - Column name (any case) or id, on the target board.
 * @param args.board - Optional board name (any case) or id.
 * @returns `{ ok: true, repo, cardId, moved, boardId, boardName, columnId,
 *   columnName }` or the refusal envelope.
 * @example
 * // tools/call params: { name: 'move_card', arguments: { repo: 'laststance/gitbox', column: 'Done' } }
 * await moveCard(ctx, { repo: 'laststance/gitbox', column: 'Done' })
 */
export async function moveCard(
  ctx: McpToolContext,
  args: { repo: string; column: string; board?: string },
): Promise<McpToolResult> {
  const rateLimit = checkRateLimit('boardCrud', ctx.ownerId)
  if (!rateLimit.allowed) {
    return mcpError(
      'RATE_LIMITED',
      rateLimit.error ?? 'Too many card move requests',
    )
  }

  const parsed = parseRepo(args.repo)
  if ('ok' in parsed) return parsed

  const found = await requirePlacement(ctx, parsed.owner, parsed.name)
  if (found.error) return found.error
  const { cardId, boardId, boardName } = found.placement

  const target =
    args.board === undefined
      ? { board: { id: boardId, name: boardName } }
      : await requireBoard(ctx, args.board)
  if (target.error) return target.error
  const { board } = target

  const [columnsOfBoard, card] = await Promise.all([
    ctx.supabase
      .from('statuslist')
      .select('id, name')
      .eq('board_id', board.id)
      .order('grid_row', { ascending: true })
      .order('grid_col', { ascending: true }),
    ctx.supabase
      .from('repocard')
      .select('status_id')
      .eq('id', cardId)
      .maybeSingle(),
  ])
  if (columnsOfBoard.error || card.error) {
    return mcpError('INTERNAL', 'Failed to read the columns of the board')
  }

  const matches = matchNameOrId(columnsOfBoard.data, args.column)
  const [column] = matches
  if (!column) {
    return mcpError(
      'COLUMN_NOT_FOUND',
      `No column named "${args.column}" on board "${board.name}"`,
      { availableColumns: columnsOfBoard.data },
    )
  }
  if (matches.length > 1) {
    return mcpError(
      'AMBIGUOUS_COLUMN',
      `Several columns of board "${board.name}" match "${args.column}" — pass the column id instead`,
      { matches },
    )
  }

  const place = {
    boardId: board.id,
    boardName: board.name,
    columnId: column.id,
    columnName: column.name,
  }
  if (card.data?.status_id === column.id) {
    return { ok: true, repo: args.repo, cardId, moved: false, ...place }
  }

  try {
    await moveCardToBoardCore({
      supabase: ctx.supabase,
      ownerId: ctx.ownerId,
      cardId,
      targetBoardId: board.id,
      targetStatusId: column.id,
    })
  } catch (error) {
    // No answer from the database: the one failure where the card may stand
    // in the new column. The core has reported the cause.
    if (
      error instanceof ActionUserError &&
      error.errorCode === 'MOVE_UNCONFIRMED'
    ) {
      return mcpError(
        'OPERATION_FAILED',
        'Could not confirm that the card was moved',
        {
          hint: 'call get_project_info to see the column of the card; calling move_card again is harmless',
        },
      )
    }
    return mcpError('OPERATION_FAILED', 'Failed to move the card')
  }
  return { ok: true, repo: args.repo, cardId, moved: true, ...place }
}

/**
 * `add_repository_to_board` — place a GitHub repository on a board.
 *
 * Board resolution is shared with `list_columns`; the insert itself is
 * {@link addRepositoriesToBoardCore}, so duplicate detection, the GitHub
 * identity confirmation and the rename release behave exactly as in the UI.
 * `statusId` falls back to the board's first column inside the core.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.board - Board name (any case) or id.
 * @param args.statusId - Optional column id.
 * @returns `{ ok: true, addedCount, cards, skipped }` or the refusal envelope.
 * @example
 * // tools/call params: { name: 'add_repository_to_board', arguments: { repo: 'laststance/drinkgo', board: 'Laststance' } }
 * await addRepositoryToBoard(ctx, { repo: 'laststance/drinkgo', board: 'Laststance' })
 */
export async function addRepositoryToBoard(
  ctx: McpToolContext,
  args: { repo: string; board: string; statusId?: string },
): Promise<McpToolResult> {
  const rateLimit = checkRateLimit('addReposToBoard', ctx.ownerId)
  if (!rateLimit.allowed) {
    return mcpError(
      'RATE_LIMITED',
      rateLimit.error ?? 'Too many add repository requests',
    )
  }

  const parsed = parseRepo(args.repo)
  if ('ok' in parsed) return parsed

  const { board, error: boardError } = await requireBoard(ctx, args.board)
  if (boardError) return boardError

  try {
    const result = await addRepositoriesToBoardCore({
      supabase: ctx.supabase,
      userId: ctx.ownerId,
      githubToken: ctx.githubToken,
      boardId: board.id,
      // One GitHub token serves every user of this server, and it sees
      // public repositories only
      isPublicOnly: true,
      // Stop dispatching backfill GitHub calls past this budget (in-flight
      // ones finish; the rest sort first on the next call): 5s dispatching +
      // up to 10s for one in-flight fetch + up to 10s for the GitHub confirm
      // + ~2s of placement reads and the insert ≈ 27s, and up to 10s before
      // that for the check of the token. `maxDuration` of the route has room.
      maxBackfillMs: 5_000,
      ...(args.statusId ? { statusId: args.statusId } : {}),
      // Only owner and name are sent: the schema's `id` is optional and the
      // core fills it (and the `meta` snapshot) from GitHub's own answer.
      repos: [{ owner: { login: parsed.owner }, name: parsed.name }],
    })
    return {
      ok: true,
      board,
      addedCount: result.addedCount,
      cards: result.cards.map((card) => ({
        id: card.id,
        repoOwner: card.repoOwner,
        repoName: card.repoName,
        statusId: card.statusId,
        order: card.order,
      })),
      skipped: result.skipped,
    }
  } catch (error) {
    // A refusal the core wrote for the caller (GitHub could not confirm,
    // lost add race, board without columns) — message is safe to show.
    if (error instanceof ActionUserError) {
      // The hint is the same for a private repository and for one that does
      // not exist, so the answer never tells which it is
      return error.message === REPOSITORY_UNCONFIRMED_MESSAGE
        ? mcpError('OPERATION_FAILED', error.message, {
            hint: 'check the spelling, and try once more in case GitHub was busy; only public repositories can be added here, so the user adds a private one in GitBox, and the other tools work on its card then',
          })
        : mcpError('OPERATION_FAILED', error.message)
    }
    // Anything else is an internal failure (a raw DB error would leak
    // schema detail); the core already logged the original error.
    return mcpError('INTERNAL', 'Failed to add repository')
  }
}

/** The version a `links` merge of `add_project_links` writes against. */
interface MemoryLinkSnapshot extends MemoryVersion {
  links: ProjectLink[]
}

/**
 * Re-read a memory row for another merge round of `add_project_links`.
 *
 * Called when the version-checked update matched nothing — a write landed
 * between the snapshot and the update — so the merge needs fresh links and
 * a fresh version.
 *
 * @param ctx - Per-request MCP context.
 * @param memoryId - The `projectinfo.id` of the row.
 * @returns The row's id, links and `updated_at`, or the refusal envelope.
 */
async function readMemoryLinkSnapshot(
  ctx: McpToolContext,
  memoryId: string,
): Promise<MemoryLinkSnapshot | McpErrorEnvelope> {
  const { data, error } = await ctx.supabase
    .from('projectinfo')
    .select('id, links, updated_at')
    .eq('id', memoryId)
    .eq('user_id', ctx.ownerId)
    .maybeSingle()

  if (error) return mcpError('INTERNAL', 'Failed to read project info')
  // The row vanished mid-merge — same answer the retry limit gives
  if (!data) {
    return mcpError(
      'CONFLICT',
      'The project info changed while the links were merged — run the call again',
    )
  }
  return {
    id: data.id,
    links: normalizeLinks(data.links),
    updatedAt: data.updated_at,
  }
}

/**
 * `add_project_links` — merge links into a repository's memory.
 *
 * Server-side read-modify-write, version-checked: an existing row is
 * updated through `links` only — the note is never sent, so a note saved
 * between the read and the write survives (a restored copy could not).
 * The update carries the `updated_at` it read as the version guard (a
 * trigger bumps it on every write): a concurrent write leaves the update
 * unmatched, and the merge re-reads and retries, `CONFLICT` after three
 * lost rounds. A repository with no row gets one through a plain insert —
 * `note: ''` plus the links; a row created concurrently makes the insert
 * fail (23505) rather than overwrite, and the merge falls back to the
 * version-checked update. A conflicting row that carries another
 * repository's confirmed GitHub id — an orphan memory the card's embed
 * cannot see — is refused outright: every retry would hit it the same.
 * Links dedupe by `url` (first occurrence wins).
 * `type` accepts any non-empty string — custom user presets are
 * legitimate.
 *
 * @param ctx - Per-request MCP context.
 * @param args.repo - `owner/name`.
 * @param args.links - `{ type, url }` entries to merge.
 * @returns `{ ok: true, repo, links }` or the refusal envelope.
 * @example
 * // tools/call params: { name: 'add_project_links', arguments: { repo: 'laststance/gitbox', links: [{ type: 'vercel', url: 'https://x.vercel.app' }] } }
 * await addProjectLinks(ctx, { repo: 'laststance/gitbox', links: [{ type: 'vercel', url: 'https://x.vercel.app' }] })
 */
export async function addProjectLinks(
  ctx: McpToolContext,
  args: { repo: string; links: { type: string; url: string }[] },
): Promise<McpToolResult> {
  const rateLimit = checkRateLimit('projectInfo', ctx.ownerId)
  if (!rateLimit.allowed) {
    return mcpError(
      'RATE_LIMITED',
      rateLimit.error ?? 'Too many project info requests',
    )
  }

  const parsed = parseRepo(args.repo)
  if ('ok' in parsed) return parsed

  // Validate every link before touching the database
  for (const [index, link] of args.links.entries()) {
    if (typeof link.type !== 'string' || link.type.trim().length === 0) {
      return mcpError(
        'INVALID_LINK_TYPE',
        'Each link needs a non-empty "type" — any preset value or a custom one',
        { hint: 'call list_link_presets to see valid types' },
      )
    }
    // projectLinkUrlSchema accepts '' (its other callers filter empties
    // out), but this tool only adds links — an empty url is a mistake.
    if (link.url === '') {
      return mcpError(
        'INVALID_LINK_URL',
        `links[${index}] (type "${link.type}"): "url" must not be empty`,
      )
    }
    const urlResult = projectLinkUrlSchema.safeParse(link.url)
    if (!urlResult.success) {
      return mcpError(
        'INVALID_LINK_URL',
        `"${link.url}": ${urlResult.error.issues[0]?.message ?? 'invalid URL'}`,
      )
    }
  }

  const found = await requirePlacement(ctx, parsed.owner, parsed.name)
  if (found.error) return found.error

  const info = await readCardProjectInfo(ctx, found.placement.cardId)
  if ('ok' in info) return info

  let snapshot: MemoryLinkSnapshot

  if (info.memoryId === null) {
    // No memory row yet: create it with a plain insert — not the upsert of
    // writeRepositoryMemory, whose ON CONFLICT update would send `note: ''`
    // over a note a concurrent write just saved. An insert that loses the
    // race only fails; it never overwrites.
    const merged = mergeLinksByUrl(info.links, args.links)
    const { error: insertError } = await ctx.supabase
      .from('projectinfo')
      .insert({
        repo_owner: info.repository.repo_owner,
        repo_name: info.repository.repo_name,
        // A null or missing id must not overwrite a confirmed one on the
        // conflicting row — leave the column out so the row keeps it.
        ...(typeof info.repository.github_repo_id === 'number'
          ? { github_repo_id: info.repository.github_repo_id }
          : {}),
        user_id: ctx.ownerId,
        note: '',
        // Plain literals so `links` satisfies the `Json` column type
        links: merged.map((link) => ({ type: link.type, url: link.url })),
      })

    if (!insertError) {
      return {
        ok: true,
        repo: args.repo,
        cardId: found.placement.cardId,
        links: merged,
      }
    }
    if (!isUniqueViolation(insertError)) {
      // Fixed message: a raw PostgREST error would leak schema detail.
      return mcpError('OPERATION_FAILED', 'Failed to write project links')
    }

    // 23505: a row already holds this (user_id, repo_key). Read it directly
    // — the card's computed relationship cannot see it when it carries a
    // different confirmed GitHub id, so the embed re-read would mistake an
    // orphan memory for a vanished one.
    const { data: conflicting, error: conflictingError } = await ctx.supabase
      .from('projectinfo')
      .select('id, github_repo_id, links, updated_at')
      .eq('user_id', ctx.ownerId)
      .eq(
        'repo_key',
        toRepoIdentifier(info.repository.repo_owner, info.repository.repo_name),
      )
      .maybeSingle()
    if (conflictingError) {
      return mcpError('INTERNAL', 'Failed to read project info')
    }
    if (!conflicting) {
      // The row that made the insert fail is already gone — a retry can
      // succeed, so this stays the retryable conflict answer.
      return mcpError(
        'CONFLICT',
        'The project info changed while the links were merged — run the call again',
      )
    }

    // The row is another repository's memory when both ids are confirmed
    // and differ: invisible to the card, it would make every retry hit the
    // same conflict. `writeRepositoryMemory` answers this same state with
    // this sentence.
    const cardGitHubRepoId = info.repository.github_repo_id
    const memoryGitHubRepoId = conflicting.github_repo_id
    if (
      typeof cardGitHubRepoId === 'number' &&
      typeof memoryGitHubRepoId === 'number' &&
      memoryGitHubRepoId !== cardGitHubRepoId
    ) {
      return mcpError(
        'OPERATION_FAILED',
        'Memory belongs to another repository',
      )
    }

    // A concurrent write created this repository's own row between the
    // read and the insert. Merge into it through the version-checked
    // update path — the retry never sends `note`, so what the other write
    // saved survives.
    snapshot = {
      id: conflicting.id,
      links: normalizeLinks(conflicting.links),
      updatedAt: conflicting.updated_at,
    }
  } else {
    snapshot = {
      id: info.memoryId,
      links: info.links,
      updatedAt: info.updatedAt,
    }
  }

  for (let attempt = 0; attempt < MEMORY_WRITE_MAX_ATTEMPTS; attempt++) {
    const merged = mergeLinksByUrl(snapshot.links, args.links)
    const { written, error } = await updateMemoryIfUnchanged(
      ctx.supabase,
      ctx.ownerId,
      snapshot,
      // Plain literals so `links` satisfies the `Json` column type
      { links: merged.map((link) => ({ type: link.type, url: link.url })) },
    )

    if (error) {
      return mcpError('OPERATION_FAILED', 'Failed to write project links')
    }
    if (written) {
      return {
        ok: true,
        repo: args.repo,
        cardId: found.placement.cardId,
        links: merged,
      }
    }

    // A write landed between the read and this update: re-read and merge again
    const reread = await readMemoryLinkSnapshot(ctx, snapshot.id)
    if ('ok' in reread) return reread
    snapshot = reread
  }

  return mcpError(
    'CONFLICT',
    'The project info changed while the links were merged — run the call again',
  )
}

// ========================================
// Registration
// ========================================

/** The `repo` argument every tool about one repository takes. */
export const repoInput = z
  .string()
  .describe('GitHub repository as "owner/name", e.g. "laststance/gitbox"')

/**
 * The `add_repository_to_board` arguments.
 *
 * `statusId` must be non-empty when sent: an empty string would slip through
 * a plain `z.string()` and the tool's `args.statusId ? … : {}` spread would
 * read it as "no column given", silently landing the card in the first
 * column instead of refusing the call.
 */
export const addRepositoryToBoardInputSchema = z.object({
  repo: repoInput,
  board: z.string().describe('Board name (any case) or id — see list_boards'),
  statusId: z.string().min(1).optional(),
})

/**
 * Run a tool for an agent: limit, audit, and the shape MCP expects.
 *
 * Every registered tool goes through here. The limit counts all calls of a
 * user, whichever agent makes them; the tools that write have a lower one of
 * their own besides.
 *
 * @param ctx - Per-request MCP context.
 * @param tool - The registered name, for the audit trail.
 * @param run - The tool itself.
 * @returns The CallToolResult with the tool's envelope as text.
 */
export async function runTool(
  ctx: McpToolContext,
  tool: string,
  run: () => Promise<McpToolResult>,
) {
  let result: McpToolResult
  let thrownMessage: string | undefined
  try {
    const rateLimit = checkRateLimit('mcpCall', ctx.ownerId)
    result = rateLimit.allowed
      ? await run()
      : mcpError('RATE_LIMITED', rateLimit.error ?? 'Too many agent requests')
  } catch (error) {
    // A tool that threw instead of refusing: answer the generic envelope —
    // a raw error message could leak schema detail to the agent. Nobody but
    // Sentry hears of it, so it raises an issue there.
    Sentry.captureException(error, { tags: { action: `mcp.${tool}` } })
    thrownMessage = error instanceof Error ? error.message : String(error)
    result = mcpError('INTERNAL', 'The tool failed — run the call again')
  }
  logSecurityEvent('mcp_tool_call', {
    tool,
    userId: ctx.ownerId,
    clientId: ctx.clientId,
    ok: result.ok,
    // The thrown detail stays in the audit trail (Sentry), never in the reply.
    ...(thrownMessage !== undefined ? { error: thrownMessage } : {}),
  })
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    // isError marks a refusal as a tool error for the agent, while the
    // envelope stays parseable from the text content.
    ...(result.ok ? {} : { isError: true }),
  }
}

/**
 * Register the tools for boards, cards and project memory on an MCP server.
 *
 * Called once per request by the `createMcpHandler` initializer in
 * `src/app/api/mcp/route.ts` (the transport is stateless, so each request
 * gets a fresh server), next to {@link registerV1Tools}.
 *
 * @param server - The fresh {@link McpServer} for this request.
 * @param ctx - Per-request MCP context (owner-scoped service client).
 * @example
 * // inside the createMcpHandler server factory (src/app/api/mcp/route.ts)
 * registerGitboxTools(server, ctx)
 */
export function registerGitboxTools(
  server: McpServer,
  ctx: McpToolContext,
): void {
  server.registerTool(
    'list_boards',
    {
      title: 'List boards',
      description:
        'List every board of the user, in display order. Use the name or id in add_repository_to_board and list_columns.',
      inputSchema: z.object({}),
    },
    async () => runTool(ctx, 'list_boards', async () => listBoards(ctx)),
  )

  server.registerTool(
    'list_columns',
    {
      title: 'List columns',
      description:
        'List the status columns of a board in display order (grid_row, grid_col). board is a board name (any case) or id.',
      inputSchema: z.object({ board: z.string() }),
    },
    async (args) =>
      runTool(ctx, 'list_columns', async () => listColumns(ctx, args)),
  )

  server.registerTool(
    'list_repo_placements',
    {
      title: 'List repository placements',
      description:
        'List which board holds each repository card of the owner — whether a repository is placed anywhere.',
      inputSchema: z.object({}),
    },
    async () =>
      runTool(ctx, 'list_repo_placements', async () => listRepoPlacements(ctx)),
  )

  server.registerTool(
    'list_link_presets',
    {
      title: 'List link presets',
      description:
        'List the built-in project link types and the user-defined presets. Call before add_project_links to pick a "type".',
      inputSchema: z.object({}),
    },
    async () =>
      runTool(ctx, 'list_link_presets', async () => listLinkPresets(ctx)),
  )

  server.registerTool(
    'get_project_info',
    {
      title: 'Get project info',
      description:
        'Read what is saved for a repository (project memory): note, comment, links and its v1 plan with state and stepsLeft (v1 is null without a plan). Also answers the board and the column of its card. repo is "owner/name".',
      inputSchema: z.object({ repo: repoInput }),
    },
    async (args) =>
      runTool(ctx, 'get_project_info', async () => getProjectInfo(ctx, args)),
  )

  server.registerTool(
    'add_repository_to_board',
    {
      title: 'Add repository to board',
      description:
        'Add a GitHub repository to a GitBox board. repo is "owner/name"; board is a board name (any case) or id. The card lands in the first column unless statusId names another. The repository is verified against GitHub before inserting.',
      inputSchema: addRepositoryToBoardInputSchema,
    },
    async (args) =>
      runTool(ctx, 'add_repository_to_board', async () =>
        addRepositoryToBoard(ctx, args),
      ),
  )

  server.registerTool(
    'add_project_links',
    {
      title: 'Add project links',
      description:
        "Merge project links (dashboard URLs, docs, monitoring…) into a repository's project memory. Existing links are kept; duplicates by url are skipped. type is any preset value or a custom one — see list_link_presets.",
      inputSchema: z.object({
        repo: repoInput,
        links: z.array(z.object({ type: z.string(), url: z.string() })).min(1),
      }),
    },
    async (args) =>
      runTool(ctx, 'add_project_links', async () => addProjectLinks(ctx, args)),
  )

  server.registerTool(
    'move_card',
    {
      title: 'Move card',
      description:
        "Move a repository's card to the end of a column. column is a column name (any case) or id — see list_columns. The card stays on its board unless board, a board name (any case) or id, names another. A card that already is in that column keeps its place (moved: false).",
      inputSchema: z.object({
        repo: repoInput,
        column: z.string().min(1),
        board: z.string().min(1).optional(),
      }),
    },
    async (args) => runTool(ctx, 'move_card', async () => moveCard(ctx, args)),
  )
}
