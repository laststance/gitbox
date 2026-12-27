/**
 * Reads what Repository Inbox shows: every repository of the user on GitHub,
 * joined with their decisions and with the card and the memory it has here.
 */

import { isAxiosError } from 'axios'
import { z } from 'zod'

import { toV1Plan } from '@/lib/actions/mappers'
import type { ProjectLink } from '@/lib/actions/project-info'
import { requireClaims } from '@/lib/auth/require-claims'
import { getGitHubToken } from '@/lib/axios-github'
import {
  BOARD_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import { readOpenWorkCounts } from '@/lib/github/open-work-counts'
import {
  getCachedGitHubRepositoryCatalog,
  getGitHubCatalogErrorStatus,
} from '@/lib/github/repository-catalog'
import { checkRateLimit } from '@/lib/rate-limit/check'
import type {
  GitHubRepository,
  GitHubRepositoryCatalog,
} from '@/lib/types/github'
import { readEveryRow } from '@/lib/utils/read-every-row'
import { extractAllText, parseSlateValue } from '@/lib/utils/slate-utils'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'
import { linksInputSchema } from '@/lib/validations/project-info'

import {
  priorities,
  stages,
  type LastPush,
  type OpenWork,
  type PortfolioDecision,
  type PortfolioRepository,
} from './model'
import { toWebsiteUrl } from './to-website-url'

const HOUR_MS = 60 * 60 * 1000

/** What a repository without a row in `repository_portfolio` stands for. */
const NO_DECISION: PortfolioDecision = {
  stage: 'Inbox',
  priority: 'Normal',
  nextAction: '',
}

/** What arrives after the list, by GitHub's repository id. */
export type OpenWorkById = Record<
  number,
  {
    openWork: Extract<OpenWork, { status: 'known' }>
    lastPush: LastPush | null
  }
>

/** What a page shows. It is passed on to {@link usePortfolio} as it is. */
export interface Portfolio {
  repositories: PortfolioRepository[]
  /**
   * Settles later and never rejects. A repository it leaves out could not be
   * counted.
   */
  openWorkById: Promise<OpenWorkById>
  /** When the server began to read, by its clock, in milliseconds. */
  loadedAt: number
}

/**
 * How reading the repositories ended. Anything else is thrown and ends on the
 * error page of the route.
 *
 * - `ready`: the list
 * - `sign-in-needed`: no GitHub token, or GitHub refused it
 * - `too-many-requests`: `message` says so
 */
export type PortfolioLoad =
  | { status: 'ready'; portfolio: Portfolio }
  | { status: 'sign-in-needed' }
  | { status: 'too-many-requests'; message: string }

/**
 * Loads the repositories of the signed-in user for a page.
 *
 * The list comes from the catalog of the Add Repositories picker, so both
 * name the same repositories. A card and its memory belong to a repository by
 * GitHub's id, which stays through a rename; a card that has no id yet is
 * found by its name. Counting issues and pull requests takes seconds: it is
 * started here and not awaited, so pass the promise on as it is.
 *
 * Called by the page `/inbox`.
 *
 * @returns See {@link PortfolioLoad}.
 * @throws When GitHub does not answer with the list, or the database fails.
 * @example
 * const load = await loadPortfolio()
 * if (load.status === 'ready') load.portfolio.repositories.length // => 247
 */
export async function loadPortfolio(): Promise<PortfolioLoad> {
  const { claims, supabase } = await requireClaims()
  const token = await getGitHubToken()
  if (!token) return { status: 'sign-in-needed' }

  const rateLimit = checkRateLimit('githubApi', claims.sub)
  if (!rateLimit.allowed) {
    return { status: 'too-many-requests', message: rateLimit.error! }
  }

  // Before the reads: a save that lands during them counts as not read yet
  const loadedAt = Date.now()
  const [catalog, cards, decisions] = await Promise.all([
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
  const decisionById = new Map(
    decisions.map((row) => [row.github_repo_id, row]),
  )

  return {
    status: 'ready',
    portfolio: {
      repositories: catalog.repositories.map((repository) => {
        const card = findCard(repository)
        return {
          ...toRepositoryFacts(repository, loadedAt),
          ...toDecision(decisionById.get(repository.id)),
          ...toMemory(card?.projectinfo, repository.id),
          openWork: { status: 'loading' },
          card: card
            ? {
                id: card.id,
                boardId: card.board.id,
                boardName: card.board.name,
              }
            : null,
        }
      }),
      openWorkById: loadOpenWork(token, catalog.repositories, loadedAt),
      loadedAt,
    },
  }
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
  repositories: readonly GitHubRepository[],
  now: number,
): Promise<OpenWorkById> {
  const countsById = await readOpenWorkCounts(
    token,
    repositories.flatMap(({ node_id }) => (node_id ? [node_id] : [])),
  )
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
  if (!pushedAt) return null
  // Not below 0: the clock of GitHub can be ahead of this one
  const age = Math.max(0, now - Date.parse(pushedAt))
  return { at: pushedAt, hoursAgo: Math.floor(age / HOUR_MS) }
}

/** The row of the user, or what a repository without a row stands for. */
function toDecision(
  row: { stage: string; priority: string; next_action: string } | undefined,
): PortfolioDecision {
  if (!row) return NO_DECISION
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
  return {
    note: extractAllText(parseSlateValue(memory.note)).trim(),
    links: toOpenableLinks(memory.links),
    v1Plan: toV1Plan(memory),
  }
}

/**
 * The saved links that can be opened. Each is checked by itself, so one bad
 * address does not hide the others.
 */
function toOpenableLinks(savedLinks: unknown): ProjectLink[] {
  const entries = Array.isArray(savedLinks)
    ? savedLinks.map((link: unknown) => [link])
    : // The format from before the link types: one object of lists
      [savedLinks]
  return entries.flatMap((entry) => {
    const links = linksInputSchema.safeParse(entry)
    if (!links.success) return []
    return links.data.flatMap(({ type, url }) => {
      const openableUrl = toWebsiteUrl(url)
      return openableUrl ? [{ type, url: openableUrl }] : []
    })
  })
}
