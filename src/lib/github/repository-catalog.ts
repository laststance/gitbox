import { isAxiosError, type AxiosInstance } from 'axios'
import { unstable_cache } from 'next/cache'

import { createGitHubAxios } from '@/lib/axios-github'
import {
  GITHUB_CATALOG_MAX_PAGES,
  GITHUB_CATALOG_REPOSITORY_PAGE_LIMIT,
  GITHUB_REPOSITORY_AFFILIATIONS,
  GITHUB_REPOSITORY_CATALOG_CACHE_VERSION,
  GITHUB_REPOSITORY_CATALOG_REVALIDATE_SECONDS,
  GITHUB_REPOSITORY_CATALOG_WINDOW_MS,
  GITHUB_REPOSITORY_PAGE_SIZE,
} from '@/lib/constants/github'
import { createModuleLogger } from '@/lib/logger'
import type {
  GitHubOrganization,
  GitHubRepository,
  GitHubRepositoryCatalog,
  GitHubUser,
} from '@/lib/types/github'

const log = createModuleLogger('github-repository-catalog')

/** Base used when converting each SHA-256 byte into hexadecimal cache-key text. */
const HEX_RADIX = 16

/** Statuses that say there is no such repository, for this token at least. */
const GONE_STATUSES: ReadonlySet<number> = new Set([404, 451])

/** Width of one byte after hexadecimal conversion. */
const HEX_BYTE_WIDTH = 2

interface GitHubRepositoryResponse {
  id: number
  name: string
  full_name: string
  owner?: {
    login?: string
    avatar_url?: string
  } | null
  description: string | null
  stargazers_count: number
  language: string | null
  topics: string[]
  visibility: GitHubRepository['visibility']
  updated_at: string
  node_id: string
  pushed_at: string | null
  homepage: string | null
  fork: boolean
  archived: boolean
}

interface CatalogPage<T> {
  items: T[]
  upstreamItemCount: number
}

interface CatalogCacheContext {
  api: AxiosInstance
  cacheWindow: string
  tokenFingerprint: string
}

interface OrganizationRepositoryCatalog {
  organizations: GitHubOrganization[]
  repositoryResults: PromiseSettledResult<GitHubRepository[]>[]
}

interface CachedPageOptions<T> {
  cacheContext: CatalogCacheContext
  cacheKeyParts: string[]
  loadPage: () => Promise<CatalogPage<T>>
}

/**
 * Carries only a GitHub status code across Next's cache boundary so OAuth headers never reach logs.
 * @param status - Upstream HTTP status, or null when unavailable.
 * @returns A token-free error safe for Next.js cache diagnostics.
 * @example
 * new GitHubCatalogRequestError(401)
 */
class GitHubCatalogRequestError extends Error {
  readonly status: number | null

  constructor(status: number | null) {
    super(`GitHub catalog request failed with status ${status ?? 'unknown'}`)
    this.name = 'GitHubCatalogRequestError'
    this.status = status
  }
}

/**
 * Copies only the fields of the picker, of card creation and of Repository
 * Inbox, skipping malformed rows that cannot be added safely.
 * @param repository - Raw repository returned by GitHub REST.
 * @returns A compact repository, or null when owner identity is missing.
 * @example
 * selectRepository(rawRepository) // => { id: 1, full_name: 'owner/repo', ... }
 */
function selectRepository(
  repository: GitHubRepositoryResponse,
): GitHubRepository | null {
  if (!repository.owner?.login) return null

  return {
    id: repository.id,
    name: repository.name,
    full_name: repository.full_name,
    owner: {
      login: repository.owner.login,
      avatar_url: repository.owner.avatar_url ?? '',
    },
    description: repository.description,
    stargazers_count: repository.stargazers_count,
    language: repository.language,
    topics: repository.topics,
    visibility: repository.visibility,
    updated_at: repository.updated_at,
    node_id: repository.node_id,
    pushed_at: repository.pushed_at,
    homepage: repository.homepage,
    fork: repository.fork,
    archived: repository.archived,
  }
}

/**
 * Copies only identity fields needed by the repository picker filters.
 * @param user - Raw authenticated user returned by GitHub REST.
 * @returns The compact GitHub user shape consumed by GitBox.
 * @example
 * selectUser(rawUser) // => { id: 1, login: 'octocat', ... }
 */
function selectUser(user: GitHubUser): GitHubUser {
  return {
    id: user.id,
    login: user.login,
    avatar_url: user.avatar_url,
    name: user.name,
    type: user.type,
  }
}

/**
 * Copies only organization fields rendered by the repository picker.
 * @param organization - Raw organization returned by GitHub REST.
 * @returns The compact organization shape consumed by GitBox.
 * @example
 * selectOrganization(rawOrganization) // => { id: 1, login: 'laststance', ... }
 */
function selectOrganization(
  organization: GitHubOrganization,
): GitHubOrganization {
  return {
    id: organization.id,
    login: organization.login,
    avatar_url: organization.avatar_url,
    description: organization.description,
  }
}

/**
 * Converts an Axios failure into a credential-free error before Next.js can log cache refresh failures.
 * @param error - Failure raised while loading one GitHub page.
 * @returns A safe error containing only the upstream status.
 * @example
 * toSafeCatalogError(axiosError) // => GitHubCatalogRequestError
 */
function toSafeCatalogError(error: unknown): GitHubCatalogRequestError {
  return new GitHubCatalogRequestError(
    isAxiosError(error) ? (error.response?.status ?? null) : null,
  )
}

/**
 * Reads a token-free status from errors produced inside the catalog page cache.
 * @param error - Unknown error caught by the Server Action.
 * @returns The upstream GitHub status, or null for unrelated failures.
 * @example
 * getGitHubCatalogErrorStatus(error) // => 401
 */
export function getGitHubCatalogErrorStatus(error: unknown): number | null {
  return error instanceof GitHubCatalogRequestError ? error.status : null
}

/**
 * Caches one compact API page so no Data Cache entry approaches Next.js's 2 MiB limit.
 * @param options - Cache identity and the authenticated page loader.
 * @returns The cached compact items plus the raw item count used for pagination.
 * @example
 * await getCachedCatalogPage({ cacheContext, cacheKeyParts: ['repositories', 'user', '1'], loadPage })
 */
async function getCachedCatalogPage<T>({
  cacheContext,
  cacheKeyParts,
  loadPage,
}: CachedPageOptions<T>): Promise<CatalogPage<T>> {
  const getCachedPage = unstable_cache(
    async () => {
      try {
        return await loadPage()
      } catch (error) {
        // Never let Axios config.Authorization escape into Next.js cache logs.
        throw toSafeCatalogError(error)
      }
    },
    [
      GITHUB_REPOSITORY_CATALOG_CACHE_VERSION,
      cacheContext.tokenFingerprint,
      cacheContext.cacheWindow,
      ...cacheKeyParts,
    ],
    { revalidate: GITHUB_REPOSITORY_CATALOG_REVALIDATE_SECONDS },
  )

  return getCachedPage()
}

/**
 * Loads every organization in page-sized cache entries for large GitHub accounts.
 * @param cacheContext - Authenticated client and user-isolated cache identity.
 * @returns Up to 1,000 compact organizations.
 * @example
 * await fetchAllOrganizations(cacheContext) // => [{ id: 1, login: 'laststance', ... }]
 */
async function fetchAllOrganizations(
  cacheContext: CatalogCacheContext,
): Promise<GitHubOrganization[]> {
  const organizations: GitHubOrganization[] = []

  // Raw counts, rather than sanitized counts, decide whether another page exists.
  for (let page = 1; page <= GITHUB_CATALOG_MAX_PAGES; page += 1) {
    const searchParams = new URLSearchParams({
      per_page: GITHUB_REPOSITORY_PAGE_SIZE.toString(),
      page: page.toString(),
    })
    const cachedPage = await getCachedCatalogPage({
      cacheContext,
      cacheKeyParts: ['organizations', page.toString()],
      loadPage: async () => {
        const { data } = await cacheContext.api.get<GitHubOrganization[]>(
          `/user/orgs?${searchParams.toString()}`,
        )
        return {
          items: data.map(selectOrganization),
          upstreamItemCount: data.length,
        }
      },
    })

    organizations.push(...cachedPage.items)
    if (cachedPage.upstreamItemCount < GITHUB_REPOSITORY_PAGE_SIZE) break
  }

  return organizations
}

/**
 * Loads user or organization repositories into page-sized cache entries while dropping malformed rows.
 * @param cacheContext - Authenticated client and user-isolated cache identity.
 * @param organizationLogin - Organization to supplement, or undefined for `/user/repos`.
 * @returns Every compact repository of this source, one cached page at a time.
 * @example
 * await fetchAllRepositories(cacheContext, 'laststance') // => [{ id: 1, ... }]
 */
async function fetchAllRepositories(
  cacheContext: CatalogCacheContext,
  organizationLogin?: string,
): Promise<GitHubRepository[]> {
  const repositories: GitHubRepository[] = []
  const sourceKey = organizationLogin ?? 'authenticated-user'

  // A short page is the end of the source. A full page is not, including the
  // tenth, so a repository past the first 1,000 is still listed.
  for (let page = 1; ; page += 1) {
    const searchParams = new URLSearchParams({
      per_page: GITHUB_REPOSITORY_PAGE_SIZE.toString(),
      page: page.toString(),
    })

    if (organizationLogin) {
      searchParams.set('type', 'all')
    } else {
      searchParams.set('affiliation', GITHUB_REPOSITORY_AFFILIATIONS)
      searchParams.set('visibility', 'all')
      searchParams.set('sort', 'updated')
      searchParams.set('direction', 'desc')
    }

    const endpoint = organizationLogin
      ? `/orgs/${encodeURIComponent(organizationLogin)}/repos`
      : '/user/repos'
    const cachedPage = await getCachedCatalogPage({
      cacheContext,
      cacheKeyParts: ['repositories', sourceKey, page.toString()],
      loadPage: async () => {
        const { data } = await cacheContext.api.get<GitHubRepositoryResponse[]>(
          `${endpoint}?${searchParams.toString()}`,
        )
        const compactRepositories = data.reduce<GitHubRepository[]>(
          (selectedRepositories, repository) => {
            const selectedRepository = selectRepository(repository)
            if (selectedRepository)
              selectedRepositories.push(selectedRepository)
            return selectedRepositories
          },
          [],
        )

        return {
          items: compactRepositories,
          upstreamItemCount: data.length,
        }
      },
    })

    repositories.push(...cachedPage.items)
    if (!shouldFetchAnotherRepositoryPage(cachedPage.upstreamItemCount, page)) {
      // The page was full and the safety stop ended the source. Say so,
      // instead of looking like GitHub had nothing further.
      if (cachedPage.upstreamItemCount >= GITHUB_REPOSITORY_PAGE_SIZE) {
        log.warn(
          { source: sourceKey, page },
          'GitHub repository catalog stopped at the page safety limit',
        )
      }
      break
    }
  }

  return repositories
}

/**
 * Whether one more page of a repository source should be requested.
 *
 * Called by {@link fetchAllRepositories} after each page. A short page is the
 * end of the source. A full page continues, including past the first 1,000
 * repositories, until {@link GITHUB_CATALOG_REPOSITORY_PAGE_LIMIT}.
 *
 * @param upstreamItemCount - Raw rows GitHub returned, before malformed rows are dropped.
 * @param page - The page just read, starting at 1.
 * @returns Whether the next page may still hold a repository.
 * @example
 * shouldFetchAnotherRepositoryPage(100, 10) // => true
 * shouldFetchAnotherRepositoryPage(100, 100) // => false
 */
export function shouldFetchAnotherRepositoryPage(
  upstreamItemCount: number,
  page: number,
): boolean {
  if (upstreamItemCount < GITHUB_REPOSITORY_PAGE_SIZE) return false
  return page < GITHUB_CATALOG_REPOSITORY_PAGE_LIMIT
}

/**
 * Starts every organization repository supplement immediately after membership pages resolve.
 * @param cacheContext - Authenticated client and user-isolated cache identity.
 * @returns Organizations plus settled repository groups so one unavailable org can be skipped.
 * @example
 * await fetchOrganizationRepositoryCatalog(cacheContext) // => { organizations, repositoryResults }
 */
async function fetchOrganizationRepositoryCatalog(
  cacheContext: CatalogCacheContext,
): Promise<OrganizationRepositoryCatalog> {
  let organizations: GitHubOrganization[]

  try {
    organizations = await fetchAllOrganizations(cacheContext)
  } catch (error) {
    const errorStatus = getGitHubCatalogErrorStatus(error)

    // A revoked token invalidates the catalog; optional organization failures preserve user repos.
    if (errorStatus === 401) throw error

    log.warn(
      { status: errorStatus },
      'Skipping GitHub organization list supplementation',
    )
    return { organizations: [], repositoryResults: [] }
  }

  const repositoryResults = await Promise.allSettled(
    organizations.map(
      async (organization) =>
        await fetchAllRepositories(cacheContext, organization.login),
    ),
  )

  return { organizations, repositoryResults }
}

/**
 * Merges user and organization results by GitHub ID while preserving the user-updated order first.
 * @param repositoryGroups - User repositories followed by each organization result.
 * @returns One duplicate-free repository list.
 * @example
 * mergeRepositories([[repoA], [repoA, repoB]]) // => [repoA, repoB]
 */
function mergeRepositories(
  repositoryGroups: readonly GitHubRepository[][],
): GitHubRepository[] {
  const repositoriesById = new Map<number, GitHubRepository>()

  for (const repositoryGroup of repositoryGroups) {
    for (const repository of repositoryGroup) {
      // The first occurrence keeps `/user/repos` ordering and metadata precedence.
      if (!repositoriesById.has(repository.id)) {
        repositoriesById.set(repository.id, repository)
      }
    }
  }

  return [...repositoriesById.values()]
}

/**
 * Hashes the OAuth token so cache keys partition users without storing raw credentials.
 * @param token - GitHub OAuth token read from the httpOnly cookie.
 * @returns A lowercase SHA-256 fingerprint safe for cache-key material.
 * @example
 * await createTokenFingerprint('token') // => '3c469e9d6c5875d3...'
 */
async function createTokenFingerprint(token: string): Promise<string> {
  const tokenBytes = new TextEncoder().encode(token)
  const fingerprintBytes = await globalThis.crypto.subtle.digest(
    'SHA-256',
    tokenBytes,
  )

  return Array.from(new Uint8Array(fingerprintBytes), (byte) =>
    byte.toString(HEX_RADIX).padStart(HEX_BYTE_WIDTH, '0'),
  ).join('')
}

/**
 * Produces a rotating key so a 24-hour boundary performs a blocking miss instead of serving stale data.
 * @returns The current UTC-aligned 24-hour cache window.
 * @example
 * getCacheWindow() // => '20650'
 */
function getCacheWindow(): string {
  return Math.floor(Date.now() / GITHUB_REPOSITORY_CATALOG_WINDOW_MS).toString()
}

/** The client and the cache identity of one signed-in user. */
async function createCacheContext(token: string): Promise<CatalogCacheContext> {
  return {
    api: createGitHubAxios({ token, clearTokenCookieOnUnauthorized: false }),
    cacheWindow: getCacheWindow(),
    tokenFingerprint: await createTokenFingerprint(token),
  }
}

/**
 * Reads one repository the catalog does not list: a public one of somebody
 * else that an AI agent put on a board, or one made since the catalog was
 * cached.
 *
 * The answer is kept as long as the catalog, also when GitHub knows no such
 * repository, so a card of a deleted one costs one request a day. Called by
 * {@link loadPortfolio}, after the catalog has proven that the token is good.
 *
 * @param token - GitHub OAuth token of the signed-in user.
 * @param reference - GitHub's id when the card has one, else owner and name.
 *   After a rename both lead to the repository as it is called now.
 * @returns The repository, or `null` when GitHub does not know it or does not
 *   show it to this user.
 * @throws An error without the token, when GitHub does not answer.
 * @example
 * await getCachedGitHubRepository(token, { id: 42 }) // => { id: 42, full_name: 'octocat/hello', ... }
 * await getCachedGitHubRepository(token, { owner: 'octocat', name: 'deleted' }) // => null
 */
export async function getCachedGitHubRepository(
  token: string,
  reference: { id: number } | { owner: string; name: string },
): Promise<GitHubRepository | null> {
  const cacheContext = await createCacheContext(token)
  const path =
    'id' in reference
      ? `/repositories/${reference.id}`
      : `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.name)}`

  const { items } = await getCachedCatalogPage<GitHubRepository>({
    cacheContext,
    cacheKeyParts: ['repository', path.toLowerCase()],
    loadPage: async () => {
      try {
        const { data } =
          await cacheContext.api.get<GitHubRepositoryResponse>(path)
        const repository = selectRepository(data)
        return { items: repository ? [repository] : [], upstreamItemCount: 1 }
      } catch (error) {
        // An answer like any other: it is cached. Everything else is not
        if (GONE_STATUSES.has(toSafeCatalogError(error).status ?? 0)) {
          return { items: [], upstreamItemCount: 0 }
        }
        throw error
      }
    },
  })
  return items[0] ?? null
}

/**
 * Validates the token live, then reuses page-cached user and organization repositories for 24 hours.
 * @param token - GitHub OAuth token captured before entering any cache scope.
 * @returns Current user, organizations, and the duplicate-free repository catalog.
 * @example
 * await getCachedGitHubRepositoryCatalog('gho_secret') // => { currentUser, organizations, repositories }
 */
export async function getCachedGitHubRepositoryCatalog(
  token: string,
): Promise<GitHubRepositoryCatalog> {
  const cacheContext = await createCacheContext(token)

  // `/user` is intentionally live: revoked credentials must never unlock stale private metadata.
  const [userResponse, userRepositories, organizationCatalog] =
    await Promise.all([
      cacheContext.api.get<GitHubUser>('/user'),
      fetchAllRepositories(cacheContext),
      fetchOrganizationRepositoryCatalog(cacheContext),
    ])
  const { organizations, repositoryResults: organizationRepositoryResults } =
    organizationCatalog
  const repositoryGroups = [userRepositories]

  for (const organizationResult of organizationRepositoryResults) {
    if (organizationResult.status === 'fulfilled') {
      repositoryGroups.push(organizationResult.value)
      continue
    }

    const errorStatus = getGitHubCatalogErrorStatus(organizationResult.reason)

    // A revoked token invalidates the whole response; other org failures preserve available user repos.
    if (errorStatus === 401) {
      throw organizationResult.reason
    }

    log.warn(
      { status: errorStatus },
      'Skipping GitHub organization repository supplementation',
    )
  }

  return {
    currentUser: selectUser(userResponse.data),
    organizations,
    repositories: mergeRepositories(repositoryGroups),
  }
}
