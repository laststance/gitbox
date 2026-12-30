/**
 * Reads what the pages over all boards show: the repositories of the user on
 * GitHub, joined with the stage, priority and next action they gave each one
 * and with the card and the memory it has here.
 */

import { isAxiosError } from 'axios'
import { z } from 'zod'

import { toV1Plan } from '@/lib/actions/mappers'
import { requireClaims } from '@/lib/auth/require-claims'
import { getGitHubToken } from '@/lib/axios-github'
import {
  BOARD_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import {
  readDefaultBranches,
  type DefaultBranchFacts,
} from '@/lib/github/default-branches'
import { readOpenWorkCounts } from '@/lib/github/open-work-counts'
import {
  getCachedGitHubRepository,
  getCachedGitHubRepositoryCatalog,
  getGitHubCatalogErrorStatus,
} from '@/lib/github/repository-catalog'
import { checkRateLimit } from '@/lib/rate-limit/check'
import type {
  GitHubRepository,
  GitHubRepositoryCatalog,
} from '@/lib/types/github'
import { mapWithConcurrency } from '@/lib/utils/map-with-concurrency'
import { readEveryRow } from '@/lib/utils/read-every-row'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

import {
  priorities,
  stages,
  type DefaultBranch,
  type LastHumanCommit,
  type LastPush,
  type OpenWork,
  type PortfolioCard,
  type PortfolioEntry,
  type PortfolioRepository,
} from './model'
import { toShownMemory } from './to-shown-memory'
import { toWebsiteUrl } from './to-website-url'

const HOUR_MS = 60 * 60 * 1000

/** Requests at once for the cards whose repository is not in the catalog. */
const LOOKUPS_AT_ONCE = 10

/** What a repository without a row in `repository_portfolio` stands for. */
const NO_ENTRY: PortfolioEntry = {
  stage: 'Inbox',
  priority: 'Normal',
  nextAction: '',
}

/** The counts that arrive after the list, by GitHub's repository id. */
export type OpenWorkById = Record<
  number,
  {
    openWork: Extract<OpenWork, { status: 'known' }>
    lastPush: LastPush | null
  }
>

/** CI and the last human commit, which arrive after the list too, by the same id. */
export type DefaultBranchById = Record<
  number,
  { defaultBranch: Extract<DefaultBranch, { status: 'known' }> }
>

/** What a page shows. It is passed on to {@link usePortfolio} as it is. */
export interface Portfolio {
  repositories: PortfolioRepository[]
  /**
   * Settles later and never rejects. A repository it leaves out could not be
   * counted.
   */
  openWorkById: Promise<OpenWorkById>
  /**
   * Settles on its own, before or after the counts, and never rejects. A
   * repository it leaves out could not be read.
   */
  defaultBranchById: Promise<DefaultBranchById>
  /** When the server began to read, by its clock, in milliseconds. */
  loadedAt: number
}

/**
 * How reading the repositories ended. Anything else is thrown and ends on the
 * error page of the route.
 *
 * - `ready`: the list, and the cards that lead to no repository
 * - `sign-in-needed`: no GitHub token, or GitHub refused it
 * - `too-many-requests`: `message` says so
 */
export type PortfolioLoad =
  | {
      status: 'ready'
      portfolio: Portfolio
      /**
       * Cards whose repository GitHub does not return: deleted, out of the
       * user's reach, or GitHub gave no answer. Empty for a page that lists the
       * catalog only.
       */
      cardsWithoutRepository: PortfolioCard[]
      /**
       * GraphQL ids by GitHub's repository id, for a page that asks for more
       * ({@link loadVigil}). The browser has no use for them: do not pass them on.
       */
      nodeIdById: Record<number, string>
    }
  | { status: 'sign-in-needed' }
  | { status: 'too-many-requests'; message: string }

/**
 * Whether a page shows a repository. {@link loadPortfolio} asks before it
 * counts the open work, and the page may ask again after a change.
 */
export type IsOnPage = (
  repository: Pick<PortfolioRepository, 'stage' | 'card'>,
) => boolean

/**
 * Loads the repositories of the signed-in user for a page.
 *
 * The list comes from the catalog of the Add Repositories picker, so both
 * name the same repositories. A card and its memory belong to a repository by
 * GitHub's id, which stays through a rename; a card that has no id yet is
 * found by its name. Counting issues and pull requests, and reading CI, takes
 * seconds: both are started here and not awaited, so pass the promises on as
 * they are.
 *
 * Called by the pages `/inbox`, `/focus` and `/cockpit`, and by
 * {@link loadVigil}.
 *
 * @param isOnPage - Leave it out for the catalog as it is. With it the list
 *   also holds the repositories of cards that the catalog lacks (an AI agent
 *   can add a public repository of somebody else), and only what it accepts is
 *   listed and counted.
 * @returns See {@link PortfolioLoad}.
 * @throws When GitHub does not answer with the list, or the database fails.
 * @example
 * const load = await loadPortfolio()
 * if (load.status === 'ready') load.portfolio.repositories.length // => 247
 * await loadPortfolio(({ card }) => card !== null) // those on a board
 */
export async function loadPortfolio(
  isOnPage?: IsOnPage,
): Promise<PortfolioLoad> {
  const { claims, supabase } = await requireClaims()
  const token = await getGitHubToken()
  if (!token) return { status: 'sign-in-needed' }

  const rateLimit = checkRateLimit('githubApi', claims.sub)
  if (!rateLimit.allowed) {
    return { status: 'too-many-requests', message: rateLimit.error! }
  }

  // Before the reads: a save that lands during them counts as not read yet
  const loadedAt = Date.now()
  const [catalog, cards, entries] = await Promise.all([
    readCatalog(token),
    readEveryRow((from, to) =>
      supabase
        .from('repocard')
        .select(
          `id, repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}!inner(id, name), projectinfo(github_repo_id, note, links, ${V1_PLAN_COLUMNS})`,
        )
        .eq('board.user_id', claims.sub)
        .order('id')
        .range(from, to),
    ),
    readEveryRow((from, to) =>
      supabase
        .from('repository_portfolio')
        .select('github_repo_id, stage, priority, next_action')
        .eq('user_id', claims.sub)
        .order('github_repo_id')
        .range(from, to),
    ),
  ])
  if (!catalog) return { status: 'sign-in-needed' }

  const findCard = toCardLookup(cards)
  const listed = catalog.repositories.map((repository) => ({
    repository,
    card: findCard(repository),
  }))
  const { found, cardsWithoutRepository } = isOnPage
    ? await addRepositoriesOfCards(token, listed, cards)
    : { found: listed, cardsWithoutRepository: [] }

  const entryById = new Map(entries.map((row) => [row.github_repo_id, row]))
  if (isOnPage) {
    // Not again for a card: it is among those without a repository
    const askedIds = new Set([
      ...found.map(({ repository }) => repository.id),
      ...cards.map(({ github_repo_id }) => github_repo_id),
    ])
    found.push(
      ...(await findRepositoriesOfEntries(
        token,
        entries.filter(
          (row) =>
            !askedIds.has(row.github_repo_id) &&
            isOnPage({ stage: toEntry(row).stage, card: null }),
        ),
      )),
    )
  }
  const shown = found
    .map(({ repository, card }) => ({
      source: repository,
      repository: {
        ...toRepositoryFacts(repository, loadedAt),
        ...toEntry(entryById.get(repository.id)),
        ...toMemory(card?.projectinfo, repository.id),
        openWork: { status: 'loading' },
        defaultBranch: { status: 'loading' },
        card: card ? toPortfolioCard(card) : null,
      } satisfies PortfolioRepository,
    }))
    .filter(({ repository }) => isOnPage?.(repository) ?? true)

  const nodeIdById = Object.fromEntries(
    shown.flatMap(({ source }) =>
      source.node_id ? [[source.id, source.node_id]] : [],
    ),
  )
  const nodeIds = shown.flatMap(({ source }) =>
    source.node_id ? [source.node_id] : [],
  )
  return {
    status: 'ready',
    portfolio: {
      repositories: shown.map(({ repository }) => repository),
      openWorkById: loadOpenWork(token, nodeIds, loadedAt),
      defaultBranchById: loadDefaultBranches(token, nodeIds, loadedAt),
      loadedAt,
    },
    cardsWithoutRepository,
    nodeIdById,
  }
}

/** A repository on GitHub and the card that holds it, if any. */
interface FoundRepository {
  repository: GitHubRepository
  card: CardRow | undefined
}

/**
 * Asks GitHub for the repositories of the cards that match nothing in the
 * catalog, and adds them to the list.
 *
 * @param token - GitHub token of the signed-in user.
 * @param listed - The catalog with the cards that were found for it.
 * @param cards - Every card of the user.
 * @returns The list with each repository once, and the cards GitHub returns no
 *   repository for.
 */
async function addRepositoriesOfCards(
  token: string,
  listed: readonly FoundRepository[],
  cards: readonly CardRow[],
): Promise<{
  found: FoundRepository[]
  cardsWithoutRepository: PortfolioCard[]
}> {
  const matchedCardIds = new Set(listed.map(({ card }) => card?.id))
  const listedRepositoryIds = new Set<number | null>(
    listed.map(({ repository }) => repository.id),
  )
  const otherCards = cards.filter(
    ({ id, github_repo_id }) =>
      !matchedCardIds.has(id) &&
      // A second card of a repository that is listed with another one
      !listedRepositoryIds.has(github_repo_id),
  )
  const repositoryByCardId = new Map<string, GitHubRepository | null>()
  await mapWithConcurrency(otherCards, LOOKUPS_AT_ONCE, async (card) => {
    const repository = await getCachedGitHubRepository(
      token,
      card.github_repo_id === null
        ? { owner: card.repo_owner, name: card.repo_name }
        : { id: card.github_repo_id },
    ).catch(() => null) // No answer: the page opens without this one
    repositoryByCardId.set(card.id, repository)
  })

  const foundById = new Map(listed.map((one) => [one.repository.id, one]))
  const cardsWithoutRepository: PortfolioCard[] = []
  for (const card of otherCards) {
    const repository = repositoryByCardId.get(card.id)
    if (!repository) {
      cardsWithoutRepository.push(toPortfolioCard(card))
      continue
    }
    const known = foundById.get(repository.id)
    // Two cards of one repository, one of them from before a rename
    if (known?.card) continue
    foundById.set(repository.id, {
      repository: known?.repository ?? repository,
      card,
    })
  }
  return { found: [...foundById.values()], cardsWithoutRepository }
}

/**
 * Reads the catalog of the picker.
 *
 * @returns The catalog, or `null` when GitHub refused the token.
 * @throws An error that holds the status only. The one Axios throws holds the
 *   Authorization header, and what a page throws ends up in Sentry.
 */
async function readCatalog(
  token: string,
): Promise<GitHubRepositoryCatalog | null> {
  try {
    return await getCachedGitHubRepositoryCatalog(token)
  } catch (error) {
    const status = isAxiosError(error)
      ? (error.response?.status ?? null)
      : getGitHubCatalogErrorStatus(error)
    if (status === 401) return null
    throw new Error(
      `GitHub did not answer with the repositories: ${status ?? 'no answer'}`,
    )
  }
}

/** Counts the open work and turns GitHub's answer into what the page shows. */
async function loadOpenWork(
  token: string,
  nodeIds: readonly string[],
  now: number,
): Promise<OpenWorkById> {
  const countsById = await readOpenWorkCounts(token, nodeIds)
  return Object.fromEntries(
    Object.entries(countsById).map(([id, counts]) => [
      id,
      {
        openWork: {
          status: 'known',
          issues: counts.issues,
          pullRequests: counts.pullRequests,
        },
        // The catalog is up to a day old, this is from now
        lastPush: toLastPush(counts.pushedAt, now),
      },
    ]),
  )
}

/** Reads the default branches and turns GitHub's answer into what the page shows. */
async function loadDefaultBranches(
  token: string,
  nodeIds: readonly string[],
  now: number,
): Promise<DefaultBranchById> {
  const factsById = await readDefaultBranches(token, nodeIds)
  return Object.fromEntries(
    Object.entries(factsById).map(([id, facts]) => [
      id,
      {
        defaultBranch: {
          status: 'known',
          ci: facts.ci,
          lastHumanCommit: toLastHumanCommit(facts, now),
        },
      },
    ]),
  )
}

/** One card of the user with its board and its memory. */
interface CardRow {
  id: string
  repo_owner: string
  repo_name: string
  github_repo_id: number | null
  board: { id: string; name: string }
  projectinfo: MemoryRow | null
}

type MemoryRow = Parameters<typeof toV1Plan>[0] & {
  github_repo_id: number | null
  note: string | null
  links: unknown
}

/**
 * Asks GitHub for the repositories that have a stage and are neither in the
 * catalog nor on a board: a public one of somebody else whose card was
 * removed. One that GitHub does not return is left out.
 */
async function findRepositoriesOfEntries(
  token: string,
  entries: readonly { github_repo_id: number }[],
): Promise<FoundRepository[]> {
  const found: FoundRepository[] = []
  await mapWithConcurrency(
    entries,
    LOOKUPS_AT_ONCE,
    async ({ github_repo_id }) => {
      const repository = await getCachedGitHubRepository(token, {
        id: github_repo_id,
      }).catch(() => null)
      if (repository) found.push({ repository, card: undefined })
    },
  )
  return found
}

/**
 * Finds the card of a repository.
 *
 * By GitHub's id first: a repository that was renamed has another name than
 * its card. By name only for a card without an id. A card whose id is another
 * repository's is not the card of a namesake.
 */
function toCardLookup(
  cards: readonly CardRow[],
): (repository: GitHubRepository) => CardRow | undefined {
  const cardByGitHubId = new Map<number, CardRow>()
  const unconfirmedCardByName = new Map<string, CardRow>()
  for (const card of cards) {
    if (card.github_repo_id !== null) {
      cardByGitHubId.set(card.github_repo_id, card)
    } else {
      unconfirmedCardByName.set(
        toRepoIdentifier(card.repo_owner, card.repo_name),
        card,
      )
    }
  }
  return (repository) =>
    cardByGitHubId.get(repository.id) ??
    unconfirmedCardByName.get(
      toRepoIdentifier(repository.owner.login, repository.name),
    )
}

function toPortfolioCard(card: CardRow): PortfolioCard {
  return {
    id: card.id,
    boardId: card.board.id,
    boardName: card.board.name,
    owner: card.repo_owner,
    name: card.repo_name,
  }
}

/** What GitHub says about the repository. */
function toRepositoryFacts(repository: GitHubRepository, now: number) {
  return {
    id: repository.id,
    owner: repository.owner.login,
    name: repository.name,
    fullName: repository.full_name,
    description: repository.description,
    language: repository.language,
    topics: repository.topics,
    visibility: repository.visibility,
    isFork: repository.fork === true,
    isArchivedOnGitHub: repository.archived === true,
    lastPush: toLastPush(repository.pushed_at, now),
    websiteUrl: toWebsiteUrl(repository.homepage),
  }
}

function toLastPush(
  pushedAt: string | null | undefined,
  now: number,
): LastPush | null {
  return pushedAt
    ? { at: pushedAt, hoursAgo: countHoursAgo(pushedAt, now) }
    : null
}

function toLastHumanCommit(
  { lastHumanCommit }: DefaultBranchFacts,
  now: number,
): LastHumanCommit {
  return lastHumanCommit.status === 'found'
    ? { ...lastHumanCommit, hoursAgo: countHoursAgo(lastHumanCommit.at, now) }
    : lastHumanCommit
}

/** Full hours since a moment GitHub named. */
function countHoursAgo(moment: string, now: number): number {
  // Not below 0: the clock of GitHub can be ahead of this one
  return Math.floor(Math.max(0, now - Date.parse(moment)) / HOUR_MS)
}

/** The row of the user, or what a repository without a row stands for. */
function toEntry(
  row: { stage: string; priority: string; next_action: string } | undefined,
): PortfolioEntry {
  if (!row) return NO_ENTRY
  return {
    // The table refuses other values. A build from before a new stage still
    // has to open the page
    stage: z.enum(stages).catch('Inbox').parse(row.stage),
    priority: z.enum(priorities).catch('Normal').parse(row.priority),
    nextAction: row.next_action,
  }
}

/**
 * Note, links and v1 plan of the repository. They are shown with a card only:
 * without one there is no way to edit them.
 */
function toMemory(
  memory: MemoryRow | null | undefined,
  repositoryId: number,
): Pick<PortfolioRepository, 'note' | 'links' | 'v1Plan'> {
  // Matched by name: it may be of a repository that had this name before
  const isOfAnotherRepository =
    typeof memory?.github_repo_id === 'number' &&
    memory.github_repo_id !== repositoryId
  if (!memory || isOfAnotherRepository) {
    return { note: '', links: [], v1Plan: null }
  }
  return { ...toShownMemory(memory), v1Plan: toV1Plan(memory) }
}
