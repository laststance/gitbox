/**
 * Repo Card Duplicate Rules (Issues #215 and #461)
 *
 * One repository sits on one board of a user, unless the user has allowed it on
 * several, and never twice on a board. This module holds everything the server
 * actions need to enforce and explain that rule:
 * - {@link lookupRepoPlacements}: which boards hold each of the user's repositories
 * - {@link readIsAllowedOnSeveralBoards}: what the user has chosen
 * - {@link splitRequestedRepos}: which requested repositories can still be added
 * - {@link toUniqueViolationError}: the friendly error for a lost race
 *
 * NOT a 'use server' module — imported by `repo-cards.ts` and `board-data.ts`,
 * so the lookup never becomes a client-callable action on its own.
 *
 * Schema-order note: nothing here reads or writes `repocard.user_id`. Ownership
 * comes from the `board` join, so the same build works before and after the
 * migration that adds the column and the unique index.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import { createModuleLogger } from '@/lib/logger'
import type { Database } from '@/lib/supabase/types'
import type { RepoIdentifier } from '@/lib/types/domain-primitives'
import {
  findIndexedPlacements,
  indexBoardPlacements,
} from '@/lib/utils/find-board-placement'
import { readEveryRow } from '@/lib/utils/read-every-row'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

import { ActionUserError } from './types'

const log = createModuleLogger('repo-card-duplicates')

/** Postgres SQLSTATE for a unique constraint / unique index violation. */
const POSTGRES_UNIQUE_VIOLATION = '23505'

/**
 * Shown by the picker when the unique index rejected the insert: another tab
 * placed one of the selected repositories between the check and the insert.
 * The picker refetches placements itself, so the sentence does not ask for a
 * page reload.
 */
export const ADD_RACE_MESSAGE =
  'Nothing was added. One of the selected repositories was just placed on a board. The list is refreshing.'

/** One repository of the user that currently sits on a board. */
export interface BoardPlacement {
  /** Lowercase `owner/name`. */
  identifier: RepoIdentifier
  /** Board that holds the card. */
  boardId: string
  /** Display name of that board. */
  boardName: string
  /** Id of the card, so a link to the board can scroll to it. */
  cardId: string
  /**
   * GitHub repository id, once the API has confirmed it. Absent or null while
   * the card still has only its owner and name.
   */
  githubRepoId?: number | null
}

/** Why a requested repository was not added. */
export type SkippedReason = 'this-board' | 'other-board'

/**
 * A requested repository that was not added, with the sentence shown to the user.
 *
 * @example
 * {
 *   fullName: 'laststance/gitbox',
 *   reason: 'other-board',
 *   message: 'laststance/gitbox is already on board "Work"',
 *   boardId: 'uuid',
 *   boardName: 'Work',
 * }
 */
export interface SkippedRepository {
  /** `owner/name` as requested (original letter case). */
  fullName: string
  /** Whether the repository sits on the target board or on another one. */
  reason: SkippedReason
  /** Ready-to-show sentence. */
  message: string
  /** Board that already holds the repository. */
  boardId: string
  /** Display name of the board that already holds the repository. */
  boardName: string
}

/** The identity fields {@link splitRequestedRepos} needs from a requested repository. */
interface RequestedRepository {
  name: string
  owner: { login: string }
  /** GitHub repository id, once {@link verifyRepositoryIdentity} has confirmed it. */
  id?: number
}

/**
 * Loads every placement of the user's repositories: the cards on any of their
 * boards, each with the board that holds it.
 *
 * Called by `addRepositoriesToBoard` and `getUserRepoPlacements`, so the owner
 * filter exists in exactly one place. The read is ordered by card id and
 * continues past the row cap, so a repository past the first 1000 is still
 * named instead of looking unplaced. Row level security already limits this
 * read to the user's own boards; the explicit `board.user_id` filter keeps the
 * lookup correct by itself, so a future read policy cannot make another user's
 * cards block this user.
 *
 * @param supabase - Authenticated Supabase client (RLS applies).
 * @param userId - The current user's id (`claims.sub`).
 * @returns One {@link BoardPlacement} per card of the user, in the order of the
 *   boards on `/boards`. A repository on several boards is there several times.
 * @throws When the query fails. Callers that mutate must not continue without
 * this data (fail closed).
 * @example
 * const placements = await lookupRepoPlacements(supabase, claims.sub)
 * // => [{ identifier: 'a/b', boardId: '…', boardName: 'Work', cardId: '…' }]
 */
export async function lookupRepoPlacements(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<BoardPlacement[]> {
  // One read stops at the row cap. A card past it would be offered again,
  // and the add would end in the race sentence instead of naming the board.
  let cards
  try {
    cards = await readEveryRow((from, to) =>
      supabase
        .from('repocard')
        .select(
          `id, repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}!inner(id, user_id, name, position)`,
        )
        .eq('board.user_id', userId)
        .order('id', { ascending: true })
        .range(from, to),
    )
  } catch (error) {
    log.error({ error }, 'Repo placement lookup failed')
    throw new Error('Failed to look up repository placements')
  }

  // Sorted here: the pages of the read need the order of a unique column. Of
  // one board the cards keep it, because `toSorted` moves no equal rows
  return cards
    .toSorted((first, second) => first.board.position - second.board.position)
    .map((card) => ({
      identifier: toRepoIdentifier(card.repo_owner, card.repo_name),
      boardId: card.board.id,
      boardName: card.board.name,
      cardId: card.id,
      githubRepoId: card.github_repo_id ?? null,
    }))
}

/**
 * Reads whether the user has allowed a repository on several boards
 * (`/settings`, "Repositories on Several Boards").
 *
 * Called beside {@link lookupRepoPlacements} by an add and by the picker, and by
 * the settings page.
 *
 * @param supabase - Client scoped to the user, or the service role.
 * @param userId - The user the setting belongs to.
 * @returns `false` for a user who has never saved a setting.
 * @throws When the setting cannot be read: an add must not guess.
 * @example
 * await readIsAllowedOnSeveralBoards(supabase, claims.sub) // => false
 */
export async function readIsAllowedOnSeveralBoards(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('allow_repository_on_several_boards')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    throw new Error('Failed to read allow_repository_on_several_boards', {
      cause: error,
    })
  }
  return data?.allow_repository_on_several_boards ?? false
}

/**
 * Splits the repositories of an "Add Repositories" request into those that can
 * be inserted and those that are already placed somewhere.
 *
 * Pure function called by `addRepositoriesToBoard`. Comparison is
 * case-insensitive, and the request is de-duplicated against itself (first
 * entry wins) so one batch cannot violate the unique index on its own.
 *
 * @param requested - Repositories the user selected, in request order.
 * @param placements - Result of {@link lookupRepoPlacements}.
 * @param currentBoardId - Board the repositories are being added to.
 * @param isAllowedOnSeveralBoards - Whether cards of other boards leave a
 *   repository addable. A card on this board never does.
 * @returns
 * - `addable`: repositories to insert, in request order
 * - `skipped`: one {@link SkippedRepository} per repository already placed
 * @example
 * splitRequestedRepos(
 *   [{ name: 'gitbox', owner: { login: 'laststance' } }],
 *   [{ identifier: 'laststance/gitbox', boardId: 'b2', boardName: 'Work' }],
 *   'b1',
 *   false,
 * )
 * // => { addable: [], skipped: [{ fullName: 'laststance/gitbox', reason: 'other-board',
 * //      message: 'laststance/gitbox is already on board "Work"', boardId: 'b2', boardName: 'Work' }] }
 */
export function splitRequestedRepos<Repository extends RequestedRepository>(
  requested: Repository[],
  placements: BoardPlacement[],
  currentBoardId: string,
  isAllowedOnSeveralBoards: boolean,
): { addable: Repository[]; skipped: SkippedRepository[] } {
  // A confirmed GitHub id wins over the name, so a rename is the same card
  const indexes = indexBoardPlacements(placements)

  const addable: Repository[] = []
  const skipped: SkippedRepository[] = []
  const seenIdentifiers = new Set<RepoIdentifier>()
  const seenGitHubIds = new Set<number>()

  for (const repository of requested) {
    const identifier = toRepoIdentifier(repository.owner.login, repository.name)

    // Same repository twice in one request: keep the first, drop the rest silently
    if (seenIdentifiers.has(identifier)) continue
    if (typeof repository.id === 'number' && seenGitHubIds.has(repository.id)) {
      continue
    }
    seenIdentifiers.add(identifier)
    if (typeof repository.id === 'number') seenGitHubIds.add(repository.id)

    const fullName = `${repository.owner.login}/${repository.name}`
    const cards = findIndexedPlacements(indexes, {
      identifier,
      githubId: repository.id,
    })
    const cardOnThisBoard = cards.find(
      ({ boardId }) => boardId === currentBoardId,
    )
    const boardPlacement =
      cardOnThisBoard ?? (isAllowedOnSeveralBoards ? undefined : cards[0])

    if (boardPlacement) {
      const isOnCurrentBoard = boardPlacement === cardOnThisBoard
      skipped.push({
        fullName,
        reason: isOnCurrentBoard ? 'this-board' : 'other-board',
        message: isOnCurrentBoard
          ? `${fullName} is already on this board`
          : `${fullName} is already on board "${boardPlacement.boardName}"`,
        boardId: boardPlacement.boardId,
        boardName: boardPlacement.boardName,
      })
      continue
    }

    addable.push(repository)
  }

  return { addable, skipped }
}

/**
 * Tells whether a Supabase / PostgREST error is a Postgres unique violation.
 *
 * Deliberately does not match on the constraint name: the indexes of a board
 * and the trigger `check_other_cards_of_repository` answer with it too.
 *
 * @param error - The `error` returned by a Supabase insert or RPC call.
 * @returns `true` when the SQLSTATE is `23505`.
 * @example
 * isUniqueViolation({ code: '23505', message: 'duplicate key value …' }) // => true
 * isUniqueViolation({ code: '42501', message: 'permission denied' })     // => false
 * isUniqueViolation(null)                                                // => false
 */
export function isUniqueViolation(
  error: { code?: string } | null | undefined,
): boolean {
  return error?.code === POSTGRES_UNIQUE_VIOLATION
}

/**
 * Builds the user-facing error for a unique violation and records that the
 * race happened.
 *
 * Called by {@link addRepositoriesToBoard} when the database rejects an
 * insert the pre-check allowed, i.e. another tab or request placed the
 * repository in between. {@link ActionUserError} skips Sentry, so this writes
 * one structured warning (no repository names) to keep the frequency of the
 * race observable.
 *
 * @param params.error - The Supabase error whose code is `23505`.
 * @param params.raceMessage - Sentence shown to the user by the calling surface.
 * @param params.action - Name of the calling server action, for the log.
 * @param params.userId - Current user id, for the log.
 * @returns An {@link ActionUserError} carrying `raceMessage`; the caller throws it.
 * @example
 * if (isUniqueViolation(insertError)) {
 *   throw toUniqueViolationError({
 *     error: insertError,
 *     raceMessage: ADD_RACE_MESSAGE,
 *     action: 'addRepositoriesToBoard',
 *     userId: claims.sub,
 *   })
 * }
 */
export function toUniqueViolationError(params: {
  error: { message?: string }
  raceMessage: string
  action: string
  userId: string
}): ActionUserError {
  // The name of an index of the board, or the sentence of the trigger, which
  // names no repository
  const constraint =
    params.error.message?.match(/unique constraint "([^"]+)"/)?.[1] ??
    params.error.message ??
    'unknown'

  log.warn(
    { action: params.action, userId: params.userId, constraint },
    'Repo placement rejected by unique constraint (concurrent placement)',
  )

  return new ActionUserError(params.raceMessage)
}
