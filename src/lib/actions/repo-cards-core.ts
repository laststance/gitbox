/**
 * RepoCard add-to-board and move core logic
 *
 * The write half of {@link addRepositoriesToBoard} and
 * {@link moveCardToBoard} with the client, the user and the GitHub token
 * injected instead of read from the request: the server action calls it with
 * the signed-in user's cookie context, and the MCP endpoint
 * (`src/app/api/mcp/route.ts`) calls it with the service-role client, the
 * user of the agent and `GITBOX_MCP_GITHUB_TOKEN`. An add: board
 * ownership check, payload validation, placement split, GitHub identity
 * confirmation, rename release, order computation, batch insert. A move:
 * three ownership checks, then the database function.
 *
 * NOT a 'use server' module — it is imported by `repo-cards.ts`, which is.
 */

import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'

import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import { MOVE_UNCONFIRMED_MESSAGE } from '@/lib/constants/card-move'
import { REPOSITORY_UNCONFIRMED_MESSAGE } from '@/lib/constants/repository-identity'
import { toStoredHomepage } from '@/lib/github/to-stored-homepage'
import {
  backfillVerifiedRepositoryIds,
  lookupRepositoryByGitHubId,
  verifyRepositoryIdentities,
} from '@/lib/github/verify-repository-identity'
import { createModuleLogger } from '@/lib/logger'
import type { V1Plan } from '@/lib/models/domain'
import type { Database } from '@/lib/supabase/types'
import {
  toBoardId,
  toRepoCardId,
  toStatusListId,
  type BoardId,
  type RepoCardId,
  type StatusListId,
} from '@/lib/types/brands'
import type { ISOTimestamp, Visibility } from '@/lib/types/domain-primitives'
import { didDatabaseRefuse } from '@/lib/utils/did-database-refuse'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'
import {
  addRepositoriesRequestSchema,
  type AddRepositoriesInput,
} from '@/lib/validations/repo-card'

import {
  PROJECT_INFO_EMBED,
  REPO_CARD_COLUMNS,
  toCommentData,
  toV1Plan,
  toWebsiteLinks,
} from './mappers'
import type { CommentData } from './project-info-core'
import {
  ADD_RACE_MESSAGE,
  isUniqueViolation,
  lookupRepoPlacements,
  readIsAllowedOnSeveralBoards,
  splitRequestedRepos,
  toUniqueViolationError,
  type BoardPlacement,
  type SkippedRepository,
} from './repo-card-duplicates'
import { ActionUserError } from './types'

const log = createModuleLogger('repo-cards-core')

/**
 * Gives the cards of a repository the name it has on GitHub now: all of them in
 * one statement, or a card on another board would show the old one.
 *
 * The database moves the repository's memory along in the same transaction
 * (trigger `keep_memory_with_card`), so the note, the links and the v1 plan
 * stay with the cards. Called by {@link followRenamesOfPlacedCards} and
 * {@link releaseNamesHeldByAnotherRepository}.
 *
 * @param supabase - Authenticated client.
 * @param cardIds - Every card of the repository, with its confirmed GitHub id.
 * @param repository - Owner and name as GitHub returned them for that id.
 * @returns `false` when the card or the memory of another repository of the
 *   user has that name: nothing was changed.
 * @throws When the database fails for another reason.
 * @example
 * await renameCardsOfRepository(supabase, ['card-1'], { owner: 'laststance', name: 'gitbox' })
 */
async function renameCardsOfRepository(
  supabase: SupabaseClient<Database>,
  cardIds: string[],
  repository: { owner: string; name: string },
): Promise<boolean> {
  const { error } = await supabase
    .from('repocard')
    .update({ repo_owner: repository.owner, repo_name: repository.name })
    .in('id', cardIds)
  if (!error) return true
  if (isUniqueViolation(error)) return false
  throw new Error('Failed to update the repository name', { cause: error })
}

/**
 * Moves the cards off the names that belong to other repositories now.
 *
 * Such a card was confirmed under its own GitHub id and still has the old name
 * of its repository. Called by {@link addRepositoriesToBoardCore} before it
 * uses the names GitHub just returned: the database keeps a name to one
 * repository and would refuse them, and an agent that asks for a name would get
 * the card, the note and the v1 plan of the wrong repository.
 *
 * @param supabase - Authenticated client.
 * @param repositories - Repositories GitHub just confirmed.
 * @param placements - Every card the user already has.
 * @param githubToken - Bearer to send GitHub instead of the cookie token, when set.
 * @throws {@link ActionUserError} when GitHub does not say what the card's
 *   repository is called now, or another card or memory has that name.
 * @example
 * await releaseNamesHeldByAnotherRepository(supabase, confirmed, placements)
 */
async function releaseNamesHeldByAnotherRepository(
  supabase: SupabaseClient<Database>,
  repositories: Array<{
    id?: number
    name: string
    owner: { login: string }
  }>,
  placements: BoardPlacement[],
  githubToken?: string,
): Promise<void> {
  for (const repository of repositories) {
    // Only a GitHub-confirmed id can prove this repository owns the name now
    if (typeof repository.id !== 'number') continue
    const repositoryId = repository.id
    const identifier = toRepoIdentifier(repository.owner.login, repository.name)
    const held = placements.find(
      (placement) =>
        placement.identifier === identifier &&
        typeof placement.githubRepoId === 'number' &&
        placement.githubRepoId !== repositoryId,
    )
    if (!held || typeof held.githubRepoId !== 'number') continue

    // The cookie path keeps the historic one-argument call: an explicit
    // trailing `undefined` does not match `toHaveBeenCalledWith(99)` in
    // the placement tests.
    const current = githubToken
      ? await lookupRepositoryByGitHubId(held.githubRepoId, githubToken)
      : await lookupRepositoryByGitHubId(held.githubRepoId)
    if (current.outcome !== 'confirmed') {
      throw new ActionUserError(REPOSITORY_UNCONFIRMED_MESSAGE)
    }
    const currentIdentifier = toRepoIdentifier(
      current.repository.owner,
      current.repository.name,
    )
    // GitHub still gives this name to the card's id, so it is not free
    if (currentIdentifier === identifier) {
      throw new ActionUserError(REPOSITORY_UNCONFIRMED_MESSAGE)
    }

    const cardIds = placements
      .filter(({ githubRepoId }) => githubRepoId === held.githubRepoId)
      .map(({ cardId }) => cardId)
    if (
      !(await renameCardsOfRepository(supabase, cardIds, current.repository))
    ) {
      throw new ActionUserError('Another repository already saved that name')
    }
  }
}

/**
 * Renames the cards whose repository was asked for under its new name.
 *
 * The user has cards of that repository, and they still have the old name. The
 * MCP tools find a card by its name: without this an agent hears "already on
 * this board" and then finds no card, and a card that is added now would be
 * the only one with the new name. Called by
 * {@link addRepositoriesToBoardCore}, after
 * {@link releaseNamesHeldByAnotherRepository} took other cards off the name.
 *
 * @param supabase - Authenticated client.
 * @param repositories - Repositories GitHub just confirmed.
 * @param placements - Every card the user already has.
 * @example
 * await followRenamesOfPlacedCards(supabase, confirmed, placements)
 */
async function followRenamesOfPlacedCards(
  supabase: SupabaseClient<Database>,
  repositories: Array<{ id?: number; name: string; owner: { login: string } }>,
  placements: BoardPlacement[],
): Promise<void> {
  for (const { id, name, owner } of repositories) {
    const renamedCardIds = placements
      .filter(
        (placement) =>
          typeof id === 'number' &&
          placement.githubRepoId === id &&
          placement.identifier !== toRepoIdentifier(owner.login, name),
      )
      .map(({ cardId }) => cardId)
    // The memory of a repository without a card can still have the name. The
    // cards keep the old one then, and the repository is on its boards all the same
    if (renamedCardIds.length > 0) {
      await renameCardsOfRepository(supabase, renamedCardIds, {
        owner: owner.login,
        name,
      })
    }
  }
}

/**
 * Server-authored card data returned from {@link addRepositoriesToBoardCore}.
 * Shaped for direct consumption by Redux optimistic updates (see
 * `BoardPageClient`'s `onRepositoriesAdded`), which maps these into
 * `RepoCardForRedux` items.
 *
 * @example
 * {
 *   id: 'uuid' as RepoCardId,
 *   boardId: 'uuid' as BoardId,
 *   statusId: 'uuid' as StatusListId,
 *   repoOwner: 'laststance',
 *   repoName: 'gitbox',
 *   order: 0,
 *   meta: { stars: 42, language: 'TypeScript', visibility: 'public' },
 *   createdAt: '2026-04-21T12:00:00Z',
 *   updatedAt: '2026-04-21T12:00:00Z',
 *   comment: { comment: 'v2 soon', color: 'blue' },
 *   v1Plan: null,
 *   websiteLinks: [],
 * }
 * // `comment`, `v1Plan` and `websiteLinks` are not fields of the card in
 * // Redux. The board page puts them in maps of their own and leaves them off
 * // the card.
 */
export interface CreatedRepoCard {
  /** Newly-inserted {@link RepoCardId}. */
  id: RepoCardId
  /** Parent {@link BoardId}. */
  boardId: BoardId
  /** Initial column (`statuslist.id`) the card lives in. */
  statusId: StatusListId
  /** GitHub repository owner login. */
  repoOwner: string
  /** GitHub repository name. */
  repoName: string
  /** Display order within the column (0-indexed). */
  order: number
  /** Snapshot of GitHub metadata (subset of `RepoCardMeta`). */
  meta: {
    stars?: number
    language?: string | null
    topics?: string[]
    visibility?: Visibility
    description?: string | null
    updatedAt?: ISOTimestamp
    githubId?: number
    homepage?: string
  }
  /** Creation timestamp (ISO-8601 UTC). */
  createdAt: ISOTimestamp
  /** Last update timestamp (ISO-8601 UTC). */
  updatedAt: ISOTimestamp
  /**
   * Comment the repository kept from an earlier card (issue #216): the board
   * shows it on the new card right away. Empty text and the default color
   * when nothing is saved.
   */
  comment: CommentData
  /** V1 plan the repository kept from an earlier card, `null` without one. */
  v1Plan: V1Plan | null
  /**
   * Addresses of the links of the type Website the repository kept: the title
   * of the new card opens the first one.
   */
  websiteLinks: string[]
}

/**
 * The id of the board's first column, the one the picker drops a card into.
 *
 * `statusLists[0]?.id` of the board page is the column the (grid_row,
 * grid_col) sort puts first — a dragged column moves in the grid and keeps
 * its `order`, so the grid is the order to read
 * (`useAddRepositoryCombobox.ts`: `resumedStatusId ?? statusLists[0]?.id`).
 * Called by {@link addRepositoriesToBoardCore} only when the caller sent no
 * column: the board page always sends one, so this adds no query to the UI.
 *
 * @param supabase - Authenticated client.
 * @param boardId - Board whose first column is wanted.
 * @returns The column id.
 * @throws `Error` when the column read itself fails;
 *   {@link ActionUserError} "This board has no column" — a board without
 *   columns cannot hold a card.
 */
async function readFirstColumnOfBoard(
  supabase: SupabaseClient<Database>,
  boardId: string,
): Promise<string> {
  const { data: column, error } = await supabase
    .from('statuslist')
    .select('id')
    .eq('board_id', boardId)
    .order('grid_row', { ascending: true })
    .order('grid_col', { ascending: true })
    .limit(1)
    .maybeSingle()

  // A failed read is not an empty board — throwing here keeps the
  // "no column" sentence for a successful read that found nothing.
  if (error) {
    throw new Error('Failed to read the board columns', { cause: error })
  }
  if (!column) {
    throw new ActionUserError('This board has no column')
  }
  return column.id
}

/**
 * Confirms a caller-chosen column belongs to the board, then returns it.
 *
 * Called by {@link addRepositoriesToBoardCore} only when `statusId` was
 * sent: the MCP `add_repository_to_board` tool takes any column id, and an
 * id of another board's column would land the card out of sight — the
 * `status_id` foreign key accepts it. Checked right where the default would
 * be read, so the mismatch is refused before the rename release, the column
 * order read or the insert.
 *
 * @param supabase - Authenticated client.
 * @param boardId - Board the column must belong to.
 * @param statusId - The caller-chosen column id.
 * @returns The column id.
 * @throws `Error` when the column read itself fails;
 *   {@link ActionUserError} "That column is not on this board" — a column
 *   of another board, or no column with that id at all.
 * @example
 * const statusId = await readColumnOnBoard(supabase, boardId, params.statusId)
 */
async function readColumnOnBoard(
  supabase: SupabaseClient<Database>,
  boardId: string,
  statusId: string,
): Promise<string> {
  const { data: column, error } = await supabase
    .from('statuslist')
    .select('id')
    .eq('id', statusId)
    .eq('board_id', boardId)
    .maybeSingle()

  // A failed read is not a mismatch — the "not on this board" sentence is
  // for a successful read that found nothing.
  if (error) {
    throw new Error('Failed to read the board columns', { cause: error })
  }
  if (!column) {
    throw new ActionUserError('That column is not on this board')
  }
  return column.id
}

/**
 * Add repositories to a board, with the client, user and GitHub token injected.
 *
 * {@link addRepositoriesToBoard} wraps this in the auth guard + rate limit and
 * passes the cookie-bound context; the MCP route passes the service-role
 * client, the user of the agent and `GITBOX_MCP_GITHUB_TOKEN`. The work is the
 * same but for `isPublicOnly`: reject malformed payloads, check
 * the board is the user's, backfill unconfirmed ids, ask GitHub who each
 * repository is, skip the ones already
 * placed (on this board, or on any while the user has not allowed several),
 * free names held by renamed repositories, then append the cards at
 * the end of the column. `meta` and `github_repo_id` are built from GitHub's
 * own answer, never from what the caller claimed.
 *
 * @param params.supabase - Client already scoped to the caller (session or
 *   service role). Ownership is re-checked here either way.
 * @param params.userId - The user the board must belong to (`claims.sub`, or
 *   the user who let the agent connect).
 * @param params.githubToken - Bearer for GitHub verification calls. When
 *   absent the cookie token path runs (UI + E2E mock token).
 * @param params.boardId - Target board id.
 * @param params.repos - Repositories to add; Zod-validated again inside.
 * @param params.statusId - Target column. Defaults to the board's first
 *   column by (grid_row, grid_col), mirroring the picker. An explicit
 *   column must belong to the board — a mismatch refuses the add.
 * @param params.isPublicOnly - Set by the MCP route, whose GitHub token
 *   belongs to the server and not to the user. A repository that GitHub does
 *   not call public is refused in the words of one that does not exist, so
 *   nobody learns that it does.
 * @param params.maxBackfillMs - Optional budget for the unconfirmed-id
 *   backfill: past it, no new GitHub fetch is dispatched (the skipped cards
 *   sort first next call). Unset means unbounded — the UI path; the MCP
 *   route passes 5s so the call fits its `maxDuration`. The backfill spends
 *   the shared token of the MCP route on cards from before 2026-10-16 only:
 *   every card since has its id.
 * @returns `{ addedCount, cards, skipped }` — repositories already placed are
 *   not an error; each comes back in `skipped` with its sentence.
 * @throws {@link ActionUserError} for refusals the caller may show (GitHub
 *   could not confirm, add race, board without columns); plain `Error`
 *   otherwise.
 * @example
 * const result = await addRepositoriesToBoardCore({
 *   supabase, userId: claims.sub, boardId, statusId, repos,
 * })
 */
export async function addRepositoriesToBoardCore(params: {
  supabase: SupabaseClient<Database>
  userId: string
  githubToken?: string
  boardId: string
  repos: AddRepositoriesInput
  statusId?: string
  isPublicOnly?: boolean
  maxBackfillMs?: number
}): Promise<{
  addedCount: number
  cards: CreatedRepoCard[]
  skipped: SkippedRepository[]
}> {
  const { supabase, userId, githubToken, boardId, repos } = params

  // Reject a malformed identity or display payload before any query.
  // Owner and name are echoed in messages. Description, stars, topics
  // and the rest of `meta` are rendered as text, so the insert below
  // copies the parsed value, never the object the caller sent.
  const parsedRequest = addRepositoriesRequestSchema.safeParse(repos)
  if (!parsedRequest.success) {
    // The picker has no selection cap, so an oversized batch is a user
    // mistake worth explaining (the schema carries the sentence);
    // anything else is a malformed request
    const tooManyRepositoriesIssue = parsedRequest.error.issues.find(
      (issue) => issue.code === 'too_big' && issue.path.length === 0,
    )
    throw tooManyRepositoriesIssue
      ? new ActionUserError(tooManyRepositoriesIssue.message)
      : new Error('Invalid repositories payload')
  }
  const requested = parsedRequest.data

  // The board and the cards this user already has do not need each
  // other's answers, so they go out together. The placement read waits
  // for the backfill: a rename confirmed in this request has to be
  // visible to the split below. A backfill failure only leaves those ids
  // null; the insert still refuses an id GitHub did not just confirm.
  // The column's last order is read later, after GitHub confirmation, so
  // two adds do not share a maximum taken before either of them inserts.
  const boardQuery = supabase
    .from('board')
    .select('id, user_id')
    .eq('id', boardId)
    .eq('user_id', userId)
    .single()
  const placementsQuery = (async (): Promise<BoardPlacement[]> => {
    try {
      await backfillVerifiedRepositoryIds(
        supabase,
        userId,
        githubToken,
        params.maxBackfillMs,
      )
    } catch (error) {
      Sentry.captureException(error, {
        tags: { action: 'backfillVerifiedRepositoryIds' },
      })
    }
    // Throws on lookup failure: never insert without it.
    return lookupRepoPlacements(supabase, userId)
  })()

  const [boardResult, placements, isAllowedOnSeveralBoards] = await Promise.all(
    [
      boardQuery,
      placementsQuery,
      // Throws when it cannot be read: an add does not guess
      readIsAllowedOnSeveralBoards(supabase, userId),
    ],
  )
  const { data: board, error: boardError } = boardResult
  if (boardError || !board) {
    throw new Error('Board not found')
  }

  // Without a column the card lands in the board's first one, the way the
  // picker drops it. A caller-chosen column must belong to this board —
  // the MCP tool takes any statusId string, and another board's column
  // would put the card out of sight — so it is verified before the
  // release, the order read and the insert.
  const statusId = params.statusId
    ? await readColumnOnBoard(supabase, boardId, params.statusId)
    : await readFirstColumnOfBoard(supabase, boardId)

  // The id on the request is whatever the caller sent, so the first
  // split uses the name only. A card that already has a confirmed id is
  // left out of that split: the name may have been taken by another
  // repository, and only GitHub can tell. Cards with no id yet still
  // match by name, and are not sent to GitHub.
  const { addable: namedAddable, skipped: namedSkipped } = splitRequestedRepos(
    requested.map((repository) => ({ ...repository, id: undefined })),
    placements.filter(
      (placement) => typeof placement.githubRepoId !== 'number',
    ),
    boardId,
    isAllowedOnSeveralBoards,
  )

  if (namedAddable.length === 0) {
    return { addedCount: 0, cards: [], skipped: namedSkipped }
  }

  // Ask GitHub, five at a time, and compare and store only that answer.
  const confirmations = await verifyRepositoryIdentities(
    namedAddable.map((repository) => ({
      owner: repository.owner.login,
      name: repository.name,
    })),
    githubToken,
  )
  // `homepage` is not a field of the request: a browser cannot choose it
  const confirmed: Array<(typeof requested)[number] & { homepage?: string }> =
    []
  const alreadyPlaced: SkippedRepository[] = []
  for (const [index, repository] of namedAddable.entries()) {
    const confirmation = confirmations[index]
    if (
      !confirmation ||
      confirmation.outcome !== 'confirmed' ||
      (params.isPublicOnly && confirmation.repository.visibility !== 'public')
    ) {
      // The user has a card of it, so they know the repository, and an agent
      // may hear where it is. GitHub has to have answered: while it is
      // silent, the name may belong to another repository by now.
      const isHiddenFromAgents =
        params.isPublicOnly &&
        confirmation !== undefined &&
        confirmation.outcome !== 'unavailable'
      const { skipped: ownCards } = isHiddenFromAgents
        ? splitRequestedRepos(
            [
              {
                ...repository,
                id:
                  confirmation.outcome === 'confirmed'
                    ? confirmation.repository.id
                    : undefined,
              },
            ],
            placements,
            boardId,
            false,
          )
        : { skipped: [] }
      if (ownCards.length > 0) {
        alreadyPlaced.push(
          ...ownCards.map((card) =>
            // The setting allows it, and only the token of the user can confirm it
            isAllowedOnSeveralBoards && card.reason === 'other-board'
              ? {
                  ...card,
                  message: `${card.message}. The user can add it to a second board in GitBox.`,
                }
              : card,
          ),
        )
        continue
      }
      throw new ActionUserError(REPOSITORY_UNCONFIRMED_MESSAGE)
    }
    const verified = confirmation.repository
    // Identity and display fields come from GitHub's own answer — the id,
    // the name it currently has, and the `meta` snapshot the card shows.
    confirmed.push({
      ...repository,
      id: verified.id,
      name: verified.name,
      owner: { login: verified.owner },
      stargazers_count: verified.stargazers_count,
      language: verified.language,
      topics: verified.topics,
      description: verified.description,
      visibility: verified.visibility,
      updated_at: verified.updated_at,
      homepage: toStoredHomepage(verified.homepage),
    })
  }

  // The names GitHub gives these repositories may still be on other cards
  await releaseNamesHeldByAnotherRepository(
    supabase,
    confirmed,
    placements,
    githubToken,
  )
  await followRenamesOfPlacedCards(supabase, confirmed, placements)

  const { addable: newRepos, skipped: confirmedSkipped } = splitRequestedRepos(
    confirmed,
    placements,
    boardId,
    isAllowedOnSeveralBoards,
  )
  const skipped = [...namedSkipped, ...alreadyPlaced, ...confirmedSkipped]

  // Everything is already placed: not an error, the caller explains why
  if (newRepos.length === 0) {
    return { addedCount: 0, cards: [], skipped }
  }

  // Read after confirmation, not with the board: an earlier maximum would
  // be shared by two adds that both pass GitHub before either inserts.
  // `.maybeSingle()`: an empty column is no error — the first card is
  // order 0. A failed read must not silently restart the orders at 0.
  const { data: maxOrderData, error: maxOrderError } = await supabase
    .from('repocard')
    .select('order')
    .eq('status_id', statusId)
    .order('order', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (maxOrderError) {
    throw new Error('Failed to read the column order')
  }
  let nextOrder = (maxOrderData?.order ?? -1) + 1

  // Add new cards
  const cardsToInsert = newRepos.map((repo) => ({
    board_id: boardId,
    status_id: statusId,
    repo_owner: repo.owner.login,
    repo_name: repo.name,
    // `id` is the one GitHub just confirmed (schema types it optional)
    github_repo_id: repo.id ?? null,
    order: nextOrder++,
    meta: {
      stars: repo.stargazers_count,
      language: repo.language,
      topics: repo.topics ?? [],
      visibility: repo.visibility,
      description: repo.description,
      updatedAt: repo.updated_at,
      // The id GitHub just confirmed for this owner and name, not the
      // number the caller sent
      githubId: repo.id,
      // Left off without a website a card may link to
      ...(repo.homepage ? { homepage: repo.homepage } : {}),
    },
  }))

  // The note, links and comment of a repository outlive its cards
  // (issue #216), and so does its v1 plan: the insert's own response
  // carries what the card shows of them, read through the computed
  // relationship
  const { data: insertedCards, error: insertError } = await supabase
    .from('repocard')
    .insert(cardsToInsert)
    .select(`${REPO_CARD_COLUMNS}, ${PROJECT_INFO_EMBED}`)

  if (insertError) {
    // Another tab placed one of these repositories after the lookup. The
    // batch insert is atomic, so nothing was added.
    if (isUniqueViolation(insertError)) {
      throw toUniqueViolationError({
        error: insertError,
        raceMessage: ADD_RACE_MESSAGE,
        action: 'addRepositoriesToBoard',
        userId,
      })
    }

    log.error({ error: insertError }, 'RepoCard insert error')
    Sentry.captureException(insertError, {
      extra: { context: 'RepoCard insert', boardId },
    })
    throw new Error('Failed to add cards: ' + insertError.message, {
      cause: insertError,
    })
  }

  // Transform database response to CreatedRepoCard format
  const createdCards: CreatedRepoCard[] = (insertedCards || []).map((card) => ({
    id: toRepoCardId(card.id),
    boardId: toBoardId(card.board_id),
    statusId: toStatusListId(card.status_id),
    repoOwner: card.repo_owner,
    repoName: card.repo_name,
    order: card.order,
    meta: card.meta as CreatedRepoCard['meta'],
    createdAt: card.created_at ?? new Date().toISOString(),
    updatedAt: card.updated_at ?? new Date().toISOString(),
    comment: toCommentData(card.projectinfo),
    v1Plan: toV1Plan(card.projectinfo),
    websiteLinks: toWebsiteLinks(card.projectinfo),
  }))

  return {
    addedCount: createdCards.length,
    cards: createdCards,
    skipped,
  }
}

/**
 * Move a card to the end of a column, on its own board or on another one,
 * with the client and the owner injected.
 *
 * {@link moveCardToBoard} wraps it in the auth guard and the rate limit; the
 * MCP tool `move_card` passes the service-role client and the user of the
 * agent. Row level security does not apply to that client and
 * the database function checks no ownership itself, so the three checks here
 * are what keeps a move inside the boards of one user.
 *
 * @param params.supabase - Client scoped to the caller.
 * @param params.ownerId - The user the card and the target board must belong to.
 * @param params.cardId - The card to move.
 * @param params.targetBoardId - Destination board.
 * @param params.targetStatusId - Destination column, on that board.
 * @throws {@link ActionUserError} when the target board has the repository
 *   already, and with the code `MOVE_UNCONFIRMED` when the database gave no
 *   answer, so the card may have moved; a plain `Error` when a check failed or
 *   the database refused the move for another reason.
 * @example
 * await moveCardToBoardCore({
 *   supabase, ownerId: claims.sub, cardId, targetBoardId, targetStatusId,
 * })
 */
export async function moveCardToBoardCore(params: {
  supabase: SupabaseClient<Database>
  ownerId: string
  cardId: string
  targetBoardId: string
  targetStatusId: string
}): Promise<void> {
  const { supabase, ownerId, cardId, targetBoardId, targetStatusId } = params

  // Fetch card with board ownership check
  const { data: card, error: cardError } = await supabase
    .from('repocard')
    .select(`*, ${BOARD_OF_CARD_RELATION}(user_id)`)
    .eq('id', cardId)
    .single()

  if (cardError || !card) {
    throw new Error('Card not found')
  }

  // Verify ownership via board's user_id
  const boardData = card.board as { user_id: string } | null
  if (!boardData || boardData.user_id !== ownerId) {
    throw new Error('Unauthorized')
  }

  // Verify target board exists and user owns it
  const { data: targetBoard, error: targetBoardError } = await supabase
    .from('board')
    .select('id, name')
    .eq('id', targetBoardId)
    .eq('user_id', ownerId)
    .single()

  if (targetBoardError || !targetBoard) {
    throw new Error('Target board not found')
  }

  // Verify target status belongs to target board
  const { data: targetStatus, error: targetStatusError } = await supabase
    .from('statuslist')
    .select('id')
    .eq('id', targetStatusId)
    .eq('board_id', targetBoardId)
    .single()

  if (targetStatusError || !targetStatus) {
    throw new Error('Status column does not belong to target board')
  }

  // No look into the target board for the same repository: its unique indexes
  // refuse a second card below. When the card there is this one, moved by a
  // request whose answer was lost, the function moves it again without harm.

  // Atomic move via RPC (calculates next order position)
  const failure = await supabase
    .rpc('move_card_to_board', {
      p_card_id: cardId,
      p_target_board_id: targetBoardId,
      p_target_status_id: targetStatusId,
    })
    .then(
      ({ error }) =>
        error && {
          cause: error,
          isRefusal: didDatabaseRefuse(error),
          isBoardTaken: isUniqueViolation(error),
        },
      // The client answers with an error and does not throw. If something
      // throws all the same, the request may be on its way.
      (thrown: unknown) => ({
        cause: thrown,
        isRefusal: false,
        isBoardTaken: false,
      }),
    )

  if (failure?.isBoardTaken) {
    throw new ActionUserError(
      `${card.repo_owner}/${card.repo_name} is already on board "${targetBoard.name}"`,
    )
  }
  if (failure) {
    log.error({ error: failure.cause }, 'move_card_to_board RPC error')
    Sentry.captureException(failure.cause, {
      extra: { context: 'move_card_to_board RPC', cardId, targetBoardId },
    })
    // The function moves the card in one transaction. Only a code of the
    // database proves that it did not: without one the card may have moved.
    if (!failure.isRefusal) {
      throw new ActionUserError(MOVE_UNCONFIRMED_MESSAGE, 'MOVE_UNCONFIRMED')
    }
    throw new Error('Failed to move card')
  }
}
