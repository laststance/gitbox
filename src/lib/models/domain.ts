/**
 * Domain Models
 *
 * Application-facing types that sit between the raw Supabase row types
 * (`src/lib/supabase/types.ts`) and the React/Redux layer. A Supabase row
 * uses snake_case columns, ISO strings, and nullable fields; a domain model
 * uses camelCase, branded IDs, and safe defaults. Conversion happens in
 * `src/lib/actions/mappers.ts`.
 *
 * Downstream consumers (components, Redux slices, hooks) should import
 * these types rather than `Tables<'...'>` — they get:
 * - camelCase naming,
 * - {@link BoardId}/{@link StatusListId}/{@link RepoCardId} branding that
 *   prevents swapping IDs across entities,
 * - named unions ({@link Visibility}, {@link CardPriority}) instead of
 *   scattered string literals.
 */

import type { BoardId, RepoCardId, StatusListId } from '@/lib/types/brands'
import type {
  ISOTimestamp,
  CardPriority,
  Visibility,
} from '@/lib/types/domain-primitives'

// ========================================
// Status List Domain Model
// ========================================

/**
 * A Kanban column within a board. Corresponds 1:1 to a `statuslist` row,
 * but camelCased and with non-null defaults applied.
 *
 * @example
 * {
 *   id: 'status-123' as StatusListId,
 *   title: 'In Progress',
 *   color: '#6B7280',
 *   gridRow: 0,
 *   gridCol: 1,
 *   boardId: 'board-456' as BoardId,
 *   createdAt: '2026-04-21T12:00:00Z',
 *   updatedAt: '2026-04-21T12:00:00Z',
 * }
 */
export interface StatusListDomain {
  /** Primary key (`statuslist.id`). */
  id: StatusListId
  /** Display title (maps to `statuslist.name`). */
  title: string
  /** Column accent color (hex). Defaults to `#6B7280` when DB value is null. */
  color: string
  /** Grid row position (0-indexed). */
  gridRow: number
  /** Grid column position (0-indexed). */
  gridCol: number
  /** Parent board (`statuslist.board_id`). */
  boardId: BoardId
  /** Creation timestamp (ISO-8601 UTC). */
  createdAt: ISOTimestamp
  /** Last update timestamp (ISO-8601 UTC). */
  updatedAt: ISOTimestamp
}

// ========================================
// Repo Card Domain Model
// ========================================

/**
 * A GitHub repository card on the board. Rich text notes, inline comments,
 * and external links live in the `projectinfo` table, keyed by the user and
 * the repository (`repo_key`), not on the card itself: they stay when the
 * card goes and come back with it (issue #216).
 *
 * @example
 * {
 *   id: 'card-123' as RepoCardId,
 *   title: 'laststance/gitbox',
 *   statusId: 'status-456' as StatusListId,
 *   boardId: 'board-789' as BoardId,
 *   repoOwner: 'laststance',
 *   repoName: 'gitbox',
 *   order: 0,
 *   meta: { stars: 42, language: 'TypeScript', visibility: 'public' },
 *   createdAt: '2026-04-21T12:00:00Z',
 *   updatedAt: '2026-04-21T12:00:00Z',
 * }
 */
export interface RepoCardDomain {
  /** Primary key (`repocard.id`). */
  id: RepoCardId
  /** Display title — `${repoOwner}/${repoName}`. */
  title: string
  /** Repository description (from GitHub metadata, cached in `meta`). */
  description?: string
  /** Parent status list (`repocard.status_id`). */
  statusId: StatusListId
  /** Parent board (`repocard.board_id`). */
  boardId: BoardId
  /** GitHub repository owner login. */
  repoOwner: string
  /** GitHub repository name. */
  repoName: string
  /** Display order within the status column (0-indexed). */
  order: number
  /** GitHub metadata snapshot (stars, language, visibility, …). */
  meta: RepoCardMeta
  /** Creation timestamp (ISO-8601 UTC). */
  createdAt: ISOTimestamp
  /** Last update timestamp (ISO-8601 UTC). */
  updatedAt: ISOTimestamp

  // UI extension fields (optional, not yet persisted)
  /** Visual priority hint. UI-only; not stored in the DB. */
  priority?: CardPriority
  /** Assignee avatar/name for UI — not yet persisted. */
  assignee?: {
    name: string
    avatar: string
  }
  /** Freeform tags for UI — not yet persisted. */
  tags?: string[]
  /** Due-date hint (ISO string) — not yet persisted. */
  dueDate?: ISOTimestamp
  /** Attachment count for UI — not yet persisted. */
  attachments?: number
  /** Cached count of inline comments on this card (from `projectinfo`). */
  commentsCount?: number
}

/**
 * Snapshot of a repository's GitHub metadata, cached in `repocard.meta`.
 * Written when the card is added and again when the user refreshes it from
 * GitHub. Every field is optional because older cards may predate a field.
 *
 * @example
 * { stars: 120, language: 'TypeScript', visibility: 'public', topics: ['react'] }
 */
export interface RepoCardMeta {
  /** Star count at the last sync. */
  stars?: number
  /** Repository `updated_at` reported by GitHub (ISO-8601). */
  updatedAt?: ISOTimestamp
  /** GitHub repo visibility. */
  visibility?: Visibility
  /** Primary language reported by GitHub (e.g. `TypeScript`). */
  language?: string
  /** Topic tags from GitHub. */
  topics?: string[]
  /** Repository description from GitHub. */
  description?: string
  /**
   * Website given on GitHub, as {@link toStoredHomepage} writes it. Missing
   * when GitHub has none, and on a card that was not refreshed since the
   * website is stored.
   */
  homepage?: string
  /**
   * GitHub repository id from GitHub's own response.
   *
   * Written when a card is added, after GitHub confirms the repository, and
   * again when the card is refreshed. A card added before that id was stored
   * may omit it. The browser does not choose the number.
   */
  githubId?: number
}

// ========================================
// V1 Plan Domain Model
// ========================================

/**
 * One step of a {@link V1Plan}. Its text names the command that passes or the
 * file that exists when it is done.
 *
 * @example
 * { text: 'README.md shows the install command', done: false }
 */
export interface V1Step {
  /** What to do. No two steps of a plan share a text, so it names the step. */
  text: string
  /** Whether the step is done on the default branch. */
  done: boolean
}

/**
 * When a repository is finished: one sentence and what is left until then.
 * Kept in the `v1_*` columns of `projectinfo`, so it belongs to the
 * repository and stays when the card goes. An agent writes it through MCP, or
 * the owner writes it on the card, and the owner approves it.
 * {@link readV1State} tells how far it is.
 *
 * @example
 * {
 *   definition: 'A React app keeps its state in the URL.',
 *   steps: [{ text: 'README.md shows the install command', done: false }],
 *   proofUrl: null,
 *   releaseUrl: null,
 *   approvedAt: '2026-12-26T09:00:00+00:00',
 *   doneAt: null,
 * }
 */
export interface V1Plan {
  /** The v1 definition: what a user can do when the repository is v1. */
  definition: string
  /** What is left until v1, three steps at most. */
  steps: V1Step[]
  /** CI run that built and tested the default branch. A plan without steps has one. */
  proofUrl: string | null
  /** The closing release, saved when an agent marks the plan done. */
  releaseUrl: string | null
  /** When the owner approved. `null` while the plan is a draft. */
  approvedAt: ISOTimestamp | null
  /** When the repository was marked v1 done. */
  doneAt: ISOTimestamp | null
}

/**
 * The part of a {@link V1Plan} that is written: the definition, the texts of
 * the steps and the proof link. An agent sends one through MCP, and the v1
 * plan dialog sends one for the owner. It has no done flags and no dates: the
 * server derives those from the plan it finds.
 *
 * @example
 * {
 *   definition: 'A React app keeps its state in the URL.',
 *   steps: ['README.md shows the install command'],
 *   proofUrl: null,
 * }
 */
export interface V1Draft {
  /** The v1 definition: what a user can do when the repository is v1. */
  definition: string
  /** The texts of the steps left, three at most. */
  steps: string[]
  /** CI run that built and tested the default branch, `null` without one. */
  proofUrl: string | null
}

/**
 * A state the owner can give a {@link V1Plan} in the v1 plan dialog. There is
 * no `ready`: that is `approved` with no step left, which the steps decide.
 *
 * @example
 * const state: V1StateChoice = 'done'
 */
export type V1StateChoice = 'draft' | 'approved' | 'done'

/**
 * What the v1 plan dialog saves: the text and the state the owner chose. Only
 * the owner sends one. An agent writes a {@link V1Draft}, which has no state,
 * so no MCP tool can approve a plan or mark it done with it.
 *
 * @example
 * {
 *   definition: 'A React app keeps its state in the URL.',
 *   steps: ['README.md shows the install command'],
 *   proofUrl: null,
 *   state: 'approved',
 * }
 */
export interface V1PlanEdit extends V1Draft {
  /** The state the plan has once it is saved. */
  state: V1StateChoice
}

/**
 * One press on a card that changes its {@link V1Plan}: approve the draft, tick
 * or untick the step with that text, mark the repository v1 done, or clear
 * the plan.
 *
 * @example
 * { type: 'checkStep', step: 'README.md exists', done: true }
 */
export type V1PlanAction =
  | { type: 'approve' }
  | { type: 'checkStep'; step: string; done: boolean }
  | { type: 'markDone' }
  | { type: 'clear' }

// ========================================
// Simplified Types for Redux (Immer compatibility)
// ========================================

/**
 * {@link RepoCardDomain} with `meta` widened to `unknown`.
 *
 * Why: Immer's recursive draft-type inference chokes on `RepoCardMeta`'s
 * deep optional fields. Treating `meta` as opaque inside Redux avoids the
 * type-system blow-up without changing the runtime value. Components should
 * narrow via `as RepoCardMeta` only if they need to read it.
 */
export type RepoCardForRedux = Omit<RepoCardDomain, 'meta'> & {
  meta: unknown
}
