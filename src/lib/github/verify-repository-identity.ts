/**
 * Confirms a repository's identity with the GitHub API.
 *
 * `meta.githubId` is whatever the browser sent. The number stored in
 * `github_repo_id`, and the number the unique index uses, has to be the id
 * GitHub itself returned for that owner and name. Called by
 * {@link addRepositoriesToBoard} before an insert and by
 * {@link getUserRepoPlacements} to fill cards that were saved before the
 * column existed.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { isAxiosError } from 'axios'

import { createGitHubAxios, getGitHubToken } from '@/lib/axios-github'
import { BOARD_OF_CARD_RELATION } from '@/lib/constants/board-bundle'
import type { Database } from '@/lib/supabase/types'
import type { Visibility } from '@/lib/types/domain-primitives'
import { mapWithConcurrency } from '@/lib/utils/map-with-concurrency'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

/** How many unconfirmed cards one picker opening confirms. The next opening continues. */
const BACKFILL_BATCH_SIZE = 25

/** GitHub requests in flight during one batch. */
const BACKFILL_CONCURRENCY = 5

/**
 * How long a checked card stays out of the batch.
 *
 * Only a `confirmed` answer stamps `github_identity_checked_at`, so the next
 * opening skips it for an hour. GitHub answers 404 both when the repository
 * is gone and when this token cannot see it, even with the `repo` scope — a
 * `gone` or `unavailable` outcome writes nothing, so the row sorts first
 * again instead of waiting for an hour.
 */
const BACKFILL_RETRY_MS = 60 * 60 * 1000

/** Statuses that mean this owner/name is not a repository GitHub will confirm. */
const GONE_STATUS = new Set([404, 451])

/** What GitHub says a repository is, ignoring anything the browser claimed. */
export interface VerifiedRepository {
  /** GitHub's numeric repository id. */
  id: number
  /** Owner login GitHub returned, which follows a rename or a transfer. */
  owner: string
  /** Repository name GitHub returned. */
  name: string
  /** Star count GitHub reported on the same response (display snapshot). */
  stargazers_count?: number
  /** Primary language GitHub detected, when any. */
  language?: string | null
  /** Topics GitHub lists on the repository. */
  topics?: string[]
  /** Description GitHub returns, when set. */
  description?: string | null
  /** Repository visibility GitHub reports. */
  visibility?: Visibility
  /** `updated_at` GitHub returned (ISO-8601). */
  updated_at?: string
  /** When the repository was made (ISO-8601). A rename keeps it. */
  created_at?: string
}

interface GitHubRepositoryResponse {
  id: number
  name: string
  owner: { login: string }
  description?: string | null
  language?: string | null
  topics?: string[]
  stargazers_count?: number
  visibility?: Visibility
  updated_at?: string
  created_at?: string
}

/**
 * Maps a `GET /repos/{owner}/{name}` (or `/repositories/{id}`) payload onto
 * the {@link VerifiedRepository} callers may store.
 *
 * Identity (`id`, `owner`, `name`) and the display fields (`meta` of a card)
 * come off the same response, so a card never has to ask GitHub twice.
 *
 * @param data - The parsed repository response.
 * @returns What GitHub says this repository is.
 */
function toVerifiedRepository(
  data: GitHubRepositoryResponse,
): VerifiedRepository {
  return {
    id: data.id,
    owner: data.owner.login,
    name: data.name,
    stargazers_count: data.stargazers_count,
    language: data.language,
    topics: data.topics,
    description: data.description,
    visibility: data.visibility,
    updated_at: data.updated_at,
    created_at: data.created_at,
  }
}

/**
 * Reads the bearer the caller pinned, else the signed-in user's cookie token.
 *
 * The MCP endpoint has no cookie store, so it hands in
 * `GITBOX_MCP_GITHUB_TOKEN`; the UI path keeps reading `gh_token_*` through
 * {@link getGitHubToken} (which also serves the E2E mock token).
 *
 * @param githubToken - Token the caller already holds, when it has one.
 * @returns The token to send to GitHub, or `null` when neither source has one.
 */
async function resolveGitHubToken(
  githubToken?: string,
): Promise<string | null> {
  return githubToken ? githubToken : await getGitHubToken()
}

/**
 * How a confirmation ended.
 *
 * `gone` is a 404 or 451: GitHub says the repository is not there — or this
 * token cannot see it — so the backfill leaves the row unchecked for the
 * next opening either way. `unavailable` is a rate limit, a timeout, a 5xx
 * or a missing token: the row must be tried again on the next opening.
 */
export type RepositoryConfirmation =
  | { outcome: 'confirmed'; repository: VerifiedRepository }
  | { outcome: 'gone' }
  | { outcome: 'unavailable' }

/**
 * Asks GitHub which repository `owner/name` is now.
 *
 * A rename answers with the same id and the current name, because the client
 * follows GitHub's redirect. A missing token, a rate limit or a failed
 * request is `unavailable`: nothing may store an id GitHub did not just
 * confirm, and the backfill must not remember it as gone.
 *
 * @param owner - Owner login to look up.
 * @param name - Repository name to look up.
 * @param githubToken - Bearer to send instead of the cookie token (the MCP
 *   route has no cookies). Falls back to {@link getGitHubToken}.
 * @returns Whether GitHub confirmed the repository, said it is gone, or did not answer.
 * @example
 * const verified = await verifyRepositoryIdentity('laststance', 'gitbox')
 * if (verified.outcome === 'confirmed') verified.repository.id // => 12345
 */
export async function verifyRepositoryIdentity(
  owner: string,
  name: string,
  githubToken?: string,
): Promise<RepositoryConfirmation> {
  const token = await resolveGitHubToken(githubToken)
  if (!token) return { outcome: 'unavailable' }

  const api = createGitHubAxios({
    token,
    clearTokenCookieOnUnauthorized: false,
  })
  try {
    const { data } = await api.get<GitHubRepositoryResponse>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    )
    if (!Number.isInteger(data.id) || data.id <= 0) {
      return { outcome: 'unavailable' }
    }
    if (!data.owner?.login || !data.name) return { outcome: 'unavailable' }
    return {
      outcome: 'confirmed',
      repository: toVerifiedRepository(data),
    }
  } catch (error) {
    // 404 and 451 are the only answers that mean the repository is gone
    const status = isAxiosError(error) ? error.response?.status : undefined
    if (typeof status === 'number' && GONE_STATUS.has(status)) {
      return { outcome: 'gone' }
    }
    return { outcome: 'unavailable' }
  }
}

/**
 * Asks GitHub which repository this id is now.
 *
 * Called when a card already confirmed under another id still spells the name
 * of a repository the user is adding. The answer is that card's current
 * owner and name, so the name can move with it.
 *
 * @param githubRepoId - The id already stored on the card.
 * @param githubToken - Bearer to send instead of the cookie token (the MCP
 *   route has no cookies). Falls back to {@link getGitHubToken}.
 * @returns The repository GitHub returns for that id, or why it did not.
 * @example
 * const current = await lookupRepositoryByGitHubId(42)
 */
export async function lookupRepositoryByGitHubId(
  githubRepoId: number,
  githubToken?: string,
): Promise<RepositoryConfirmation> {
  const token = await resolveGitHubToken(githubToken)
  if (!token) return { outcome: 'unavailable' }

  const api = createGitHubAxios({
    token,
    clearTokenCookieOnUnauthorized: false,
  })
  try {
    const { data } = await api.get<GitHubRepositoryResponse>(
      `/repositories/${githubRepoId}`,
    )
    if (!Number.isInteger(data.id) || data.id <= 0) {
      return { outcome: 'unavailable' }
    }
    if (!data.owner?.login || !data.name) return { outcome: 'unavailable' }
    return {
      outcome: 'confirmed',
      repository: toVerifiedRepository(data),
    }
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined
    if (typeof status === 'number' && GONE_STATUS.has(status)) {
      return { outcome: 'gone' }
    }
    return { outcome: 'unavailable' }
  }
}

/**
 * Confirms several repositories at once, in the same order.
 *
 * Called by {@link addRepositoriesToBoard} so a large selection does not wait
 * for one GitHub request after another. Five run at a time, the same limit as
 * the backfill.
 *
 * @param repositories - Owner and name of each repository, in request order.
 * @param githubToken - Bearer to send instead of the cookie token (the MCP
 *   route has no cookies). Falls back to {@link getGitHubToken}.
 * @returns One confirmation per repository, in that same order.
 * @example
 * const [first] = await verifyRepositoryIdentities([
 *   { owner: 'laststance', name: 'gitbox' },
 * ])
 */
export async function verifyRepositoryIdentities(
  repositories: readonly { owner: string; name: string }[],
  githubToken?: string,
): Promise<RepositoryConfirmation[]> {
  const results: RepositoryConfirmation[] = repositories.map(() => ({
    outcome: 'unavailable',
  }))
  await mapWithConcurrency(
    repositories.map((repository, index) => ({ repository, index })),
    BACKFILL_CONCURRENCY,
    async ({ repository, index }) => {
      const confirmation = await verifyRepositoryIdentity(
        repository.owner,
        repository.name,
        githubToken,
      )
      const slot = results[index]
      if (slot) results[index] = confirmation
    },
  )
  return results
}

/** A card that has no confirmed GitHub id yet. */
interface UnconfirmedCard {
  repo_owner: string
  repo_name: string
  /** When the user added the repository. */
  created_at: string | null
}

/**
 * Whether the repository GitHub returns for a card's name is the one the user
 * added, and not another one that took the name later.
 *
 * Called by {@link backfillVerifiedRepositoryIds}. It is the same repository
 * when GitHub redirects the stored name to a new one, and when it is older
 * than the card: it had this name on the day the card was added. Wrong only
 * for a repository that was renamed to this name after that day.
 *
 * @param card - The card as it is stored.
 * @param repository - What GitHub returned for the card's owner and name.
 * @returns `false` as well when either date is missing.
 * @example
 * isRepositoryOfCard(
 *   { repo_owner: 'laststance', repo_name: 'gitbox', created_at: '2026-01-02T00:00:00Z' },
 *   { id: 42, owner: 'laststance', name: 'gitbox', created_at: '2026-01-01T00:00:00Z' },
 * ) // => true
 */
function isRepositoryOfCard(
  card: UnconfirmedCard,
  repository: VerifiedRepository,
): boolean {
  const isRenamed =
    toRepoIdentifier(repository.owner, repository.name) !==
    toRepoIdentifier(card.repo_owner, card.repo_name)
  if (isRenamed) return true
  // Date.parse('') is NaN, and no comparison with NaN is true
  return (
    Date.parse(repository.created_at ?? '') < Date.parse(card.created_at ?? '')
  )
}

/**
 * Stores GitHub's id and current name on cards that have no id yet.
 *
 * The only code that confirms a card after it was added. The database copies
 * both onto the repository's memory in the same transaction (trigger
 * `keep_memory_with_card`), so the note, the links and the v1
 * plan stay with the repository when another one takes its old name.
 *
 * A card is confirmed when {@link isRepositoryOfCard} says so. When another
 * card or memory of the user has the name, the id is stored alone. When
 * another one has the id, the card stays as it is: deleting a card is not this
 * function's decision. In both cases, and for a repository that only took the
 * name, `github_identity_checked_at` keeps the card out of the next batch for
 * an hour. Without an answer of GitHub nothing is written. A 404 or 451 counts
 * as no answer: a token without the repository's scope gets it too, so it
 * proves nothing about the card.
 *
 * One call confirms at most 25 cards, five GitHub requests at a time.
 *
 * @param supabase - Authenticated client. Row level security applies.
 * @param userId - The signed-in user (`claims.sub`).
 * @param githubToken - Bearer to send instead of the cookie token (the MCP
 *   route has no cookies). Falls back to {@link getGitHubToken}.
 * @param maxBackfillMs - Optional budget: once it runs out the workers stop
 *   dispatching new GitHub fetches (in-flight ones finish). The skipped
 *   cards keep a null `github_identity_checked_at`, so they sort first on
 *   the next call. Unset means unbounded — the UI path.
 * @returns Nothing. Cards that GitHub did not confirm stay null.
 * @example
 * await backfillVerifiedRepositoryIds(supabase, claims.sub)
 */
export async function backfillVerifiedRepositoryIds(
  supabase: SupabaseClient<Database>,
  userId: string,
  githubToken?: string,
  maxBackfillMs?: number,
): Promise<void> {
  const deadlineMs =
    maxBackfillMs === undefined ? undefined : Date.now() + maxBackfillMs
  const retryBefore = new Date(Date.now() - BACKFILL_RETRY_MS).toISOString()
  const { data, error } = await supabase
    .from('repocard')
    .select(
      `id, repo_owner, repo_name, created_at, ${BOARD_OF_CARD_RELATION}!inner(user_id)`,
    )
    .eq('board.user_id', userId)
    .is('github_repo_id', null)
    .or(
      `github_identity_checked_at.is.null,github_identity_checked_at.lt."${retryBefore}"`,
    )
    .order('github_identity_checked_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(BACKFILL_BATCH_SIZE)

  if (error) {
    throw new Error('Failed to list repositories without a confirmed GitHub id')
  }
  if (!data || data.length === 0) return

  await mapWithConcurrency(data, BACKFILL_CONCURRENCY, async (card) => {
    // Past the deadline no new GitHub fetch is dispatched. The row keeps a
    // null `github_identity_checked_at`, so it sorts first next call.
    if (deadlineMs !== undefined && Date.now() >= deadlineMs) return
    const confirmation = await verifyRepositoryIdentity(
      card.repo_owner,
      card.repo_name,
      githubToken,
    )
    if (confirmation.outcome !== 'confirmed') return

    const { repository } = confirmation
    const checked = { github_identity_checked_at: new Date().toISOString() }
    const withId = { ...checked, github_repo_id: repository.id }
    // Each write asks for less than the one before
    const writes = isRepositoryOfCard(card, repository)
      ? [
          {
            ...withId,
            repo_owner: repository.owner,
            repo_name: repository.name,
          },
          withId,
          checked,
        ]
      : [checked]
    for (const fields of writes) {
      const { error: cardError } = await supabase
        .from('repocard')
        .update(fields)
        .eq('id', card.id)
        .is('github_repo_id', null)
      if (!cardError) return
      // 23505: another card or memory of the user has this name or this id
      if (cardError.code !== '23505') {
        throw new Error('Failed to store the confirmed GitHub id', {
          cause: cardError,
        })
      }
    }
  })
}
