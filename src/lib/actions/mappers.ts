/**
 * Domain Model Mappers
 *
 * The trust boundary between Supabase rows and the application's domain
 * layer. Every mapper:
 * 1. camelCases snake_case columns,
 * 2. brands the ID fields via `src/lib/types/brands.ts` factories,
 * 3. coerces nullable timestamps/colors into safe defaults.
 *
 * Keeping the `as BoardId` / `as RepoCardId` casts confined to this file
 * means the rest of the codebase can enjoy nominal IDs without scattered
 * escape hatches.
 */

import type {
  RepoCardDomain,
  RepoCardMeta,
  StatusListDomain,
  V1Plan,
} from '@/lib/models/domain'
import { findWebsiteLinks } from '@/lib/portfolio/find-website-url'
import type { Board, CommentColor, Tables } from '@/lib/supabase/types'
import { toBoardId, toRepoCardId, toStatusListId } from '@/lib/types/brands'
import {
  DEFAULT_COMMENT_COLOR,
  storedV1StepsSchema,
} from '@/lib/validations/project-info'

import { normalizeLinks, type CommentData } from './project-info-core'

export {
  BOARD_BUNDLE_SELECT,
  PROJECT_INFO_EMBED,
  REPO_CARD_COLUMNS,
} from '@/lib/constants/board-bundle'

/** The `projectinfo` columns of a card's comment. */
type CommentRow = Pick<
  Tables<'projectinfo'>,
  'comment' | 'comment_color' | 'show_comment'
>

/** The `projectinfo` column of the saved links. */
type LinksRow = Pick<Tables<'projectinfo'>, 'links'>

/** The `projectinfo` columns of a v1 plan ({@link V1_PLAN_COLUMNS}). */
type V1PlanRow = Pick<
  Tables<'projectinfo'>,
  | 'v1_definition'
  | 'v1_steps'
  | 'v1_proof_url'
  | 'v1_release_url'
  | 'v1_approved_at'
  | 'v1_done_at'
>

type StatusListRow = Tables<'statuslist'>
// user_id is the owner's and is never sent to the browser. github_repo_id and
// github_identity_checked_at are confirmed server-side for placement; the card
// columns the page reads leave them out, the way they leave user_id out.
type RepoCardRow = Omit<
  Tables<'repocard'>,
  'user_id' | 'github_repo_id' | 'github_identity_checked_at'
>

/**
 * Convert a raw Supabase `statuslist` row into a {@link StatusListDomain}.
 * Applies safe defaults for nullable columns (color, timestamps).
 *
 * @param row - Raw row from `supabase.from('statuslist').select(...)`
 * @returns Fully-populated domain object with branded IDs
 *
 * @example
 * const domain = toStatusListDomain(row)
 * // { id: 'uuid' as StatusListId, title: 'Todo', color: '#6B7280', gridRow: 0, ... }
 */
export function toStatusListDomain(row: StatusListRow): StatusListDomain {
  return {
    id: toStatusListId(row.id),
    title: row.name,
    color: row.color ?? '#6B7280',
    gridRow: row.grid_row ?? 0,
    gridCol: row.grid_col ?? 0,
    boardId: toBoardId(row.board_id),
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  }
}

/**
 * Convert a raw Supabase `repocard` row into a {@link RepoCardDomain}.
 * Parses the JSON `meta` blob (cast-based; older rows may omit fields) and
 * derives the display title from `${repo_owner}/${repo_name}`.
 *
 * @param row - Raw row from `supabase.from('repocard').select(...)`
 * @returns Fully-populated domain object with branded IDs
 *
 * @example
 * const domain = toRepoCardDomain(row)
 * // { id: 'uuid' as RepoCardId, title: 'owner/repo', meta: { stars: 42 }, ... }
 */
export function toRepoCardDomain(row: RepoCardRow): RepoCardDomain {
  const meta = (row.meta as RepoCardMeta) || {}
  return {
    id: toRepoCardId(row.id),
    title: `${row.repo_owner}/${row.repo_name}`,
    description: meta.description || '',
    statusId: toStatusListId(row.status_id),
    boardId: toBoardId(row.board_id),
    repoOwner: row.repo_owner,
    repoName: row.repo_name,
    order: row.order,
    meta: {
      stars: meta.stars,
      updatedAt: meta.updatedAt,
      visibility: meta.visibility,
      language: meta.language,
      topics: meta.topics,
      description: meta.description,
      // Checked: every page that links to it reads a text
      ...(typeof meta.homepage === 'string' ? { homepage: meta.homepage } : {}),
      // Left off when the card was saved before the id was stored
      ...(typeof meta.githubId === 'number' ? { githubId: meta.githubId } : {}),
    },
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  }
}

/**
 * Raw shape of one board fetched with its children embedded via PostgREST.
 * Mirrors {@link BOARD_BUNDLE_SELECT}.
 * `projectinfo` is an object-or-null (NOT an array): the computed relationship
 * `projectinfo(repocard)` returns the row of the card's repository and is
 * declared `ROWS 1` (issue #216); it is `null` whenever nothing is saved for
 * that repository. `getBoardBundle` returns the owner's boards only.
 */
export type BoardBundleRow = Tables<'board'> & {
  statuslist: Tables<'statuslist'>[]
  repocard: Array<
    RepoCardRow & {
      projectinfo: (CommentRow & LinksRow & V1PlanRow) | null
    }
  >
}

/**
 * Domain-shaped board bundle — everything `BoardPageClient` needs from a single
 * embed. Equivalent to the old multi-query `fetchBoardInitialData` result.
 */
export interface BoardBundle {
  /** Raw board row (the shape `BoardPageClient` expects via its `board` prop). */
  board: Board
  /** Columns sorted by grid position (gridRow asc, then gridCol asc). */
  statusLists: StatusListDomain[]
  /** Repository cards sorted by display order (asc). */
  repoCards: RepoCardDomain[]
  /** Map of cardId → comment data, with one entry per card (defaults filled). */
  comments: Record<string, CommentData>
  /**
   * Map of cardId → v1 plan of its repository, with one entry per card.
   * `null` without a plan: an entry that is there tells a plan that was
   * cleared from a card that left the board.
   */
  v1Plans: Record<string, V1Plan | null>
  /**
   * Map of cardId → addresses of its repository's links of the type Website,
   * with one entry per card. The title of the card opens the first one.
   */
  websiteLinks: Record<string, string[]>
}

/**
 * Remap one PostgREST board embed into the domain-shaped {@link BoardBundle}.
 * Pure/synchronous; exists so the embed read path produces the exact shape the
 * legacy per-table queries did. Called by `getBoardBundle` right after the
 * embed resolves. Sorts columns by gridRow then gridCol and cards by order
 * ascending, and builds a comments map, a v1 plan map and a map of website
 * links with one entry per card — filling `{ comment: '', color:
 * DEFAULT_COMMENT_COLOR, showComment: null }`, `null` and `[]` whenever
 * `projectinfo` is absent (the card has no info yet).
 *
 * @param row - Raw board row with embedded `statuslist` + `repocard(+projectinfo)`.
 * @returns A {@link BoardBundle}: raw board, sorted columns/cards, comments, v1 plans and website links by card.
 * @example
 * remapBoardEmbed({ id: 'b1', name: 'My Board', statuslist: [], repocard: [
 *   { id: 'c1', order: 0, projectinfo: { comment: 'hi', comment_color: 'blue' } },
 * ] })
 * // => { board, statusLists: [], repoCards: [card], comments: { c1: { comment: 'hi', color: 'blue', showComment: null } }, v1Plans: { c1: null }, websiteLinks: { c1: [] } }
 */
export function remapBoardEmbed(row: BoardBundleRow): BoardBundle {
  // Separate the embedded children from the plain board columns.
  const { statuslist, repocard, ...board } = row

  // Order columns by grid position: row first, then column.
  const statusLists = statuslist
    .map(toStatusListDomain)
    .sort((a, b) => a.gridRow - b.gridRow || a.gridCol - b.gridCol)

  // Order cards by their display order (asc).
  const repoCards = repocard
    .map(toRepoCardDomain)
    .sort((a, b) => a.order - b.order)

  // One comment entry per card — fill defaults when projectinfo is absent so
  // `comments[id].color` is never undefined downstream.
  const comments: Record<string, CommentData> = {}
  const v1Plans: Record<string, V1Plan | null> = {}
  const websiteLinks: Record<string, string[]> = {}
  for (const card of repocard) {
    comments[card.id] = toCommentData(card.projectinfo)
    v1Plans[card.id] = toV1Plan(card.projectinfo)
    websiteLinks[card.id] = toWebsiteLinks(card.projectinfo)
  }

  return { board, statusLists, repoCards, comments, v1Plans, websiteLinks }
}

/**
 * Turn the saved links of a repository into what the title of its card needs.
 *
 * The other links stay on the server: the board does not show them. Shared by
 * {@link remapBoardEmbed} and {@link addRepositoriesToBoardCore} (a card added
 * again opens the website its repository kept).
 *
 * @param projectInfo - The embedded row, or `null` when nothing is saved.
 * @returns The addresses of the links of the type Website, the first one first.
 * @example
 * toWebsiteLinks({ links: [{ type: 'website', url: 'https://a.test' }] }) // => ['https://a.test/']
 * toWebsiteLinks(null) // => []
 */
export function toWebsiteLinks(projectInfo: LinksRow | null): string[] {
  return findWebsiteLinks(normalizeLinks(projectInfo?.links))
}

/**
 * Turn the embedded `projectinfo` of a card into the comment the board shows,
 * with defaults when nothing is saved.
 *
 * Shared by {@link remapBoardEmbed} (every card of a board) and
 * {@link addRepositoriesToBoard} (a card added again gets the comment its
 * repository kept, issue #216).
 *
 * @param projectInfo - The embedded row, or `null` when nothing is saved.
 * @returns
 * - The saved text, color (`primary` when the color is empty) and visibility
 * - `{ comment: '', color: 'primary', showComment: null }` when `projectInfo`
 *   is `null`
 * @example
 * toCommentData({ comment: 'v2 soon', comment_color: 'blue', show_comment: false }) // => { comment: 'v2 soon', color: 'blue', showComment: false }
 * toCommentData(null) // => { comment: '', color: 'primary', showComment: null }
 */
export function toCommentData(projectInfo: CommentRow | null): CommentData {
  if (!projectInfo) {
    return { comment: '', color: DEFAULT_COMMENT_COLOR, showComment: null }
  }
  return {
    comment: projectInfo.comment || '',
    color: (projectInfo.comment_color as CommentColor) || DEFAULT_COMMENT_COLOR,
    showComment: projectInfo.show_comment,
  }
}

/**
 * Turn the `v1_*` columns of a repository's memory into its v1 plan.
 *
 * The only place that reads those columns: the board, the MCP tools and the
 * core that changes a plan all call it.
 *
 * @param projectInfo - The row, or `null` when nothing is saved for the
 *   repository.
 * @returns The plan, or `null` when the repository has none.
 * @throws When `v1_steps` is not a list of steps, which the table refuses to
 *   store (`projectinfo_v1_steps_shape`).
 * @example
 * toV1Plan({ v1_definition: 'A user can sign in.', v1_steps: [], ... })
 * // => { definition: 'A user can sign in.', steps: [], ... }
 * toV1Plan({ v1_definition: null, ... }) // => null
 */
export function toV1Plan(projectInfo: V1PlanRow | null): V1Plan | null {
  if (!projectInfo?.v1_definition) return null
  return {
    definition: projectInfo.v1_definition,
    steps: storedV1StepsSchema.parse(projectInfo.v1_steps),
    proofUrl: projectInfo.v1_proof_url,
    releaseUrl: projectInfo.v1_release_url,
    approvedAt: projectInfo.v1_approved_at,
    doneAt: projectInfo.v1_done_at,
  }
}
