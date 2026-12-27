/**
 * Counts the open issues and the open pull requests of many repositories.
 *
 * GitHub's REST list of repositories has one number for both together
 * (`open_issues_count`), so the two are asked for with GraphQL. That takes
 * seconds for a large account: {@link loadPortfolio} starts this after the
 * list is known and does not wait for it.
 */

import { isAxiosError } from 'axios'
import { z } from 'zod'

import { createGitHubAxios } from '@/lib/axios-github'
import { createModuleLogger } from '@/lib/logger'
import { mapWithConcurrency } from '@/lib/utils/map-with-concurrency'

const log = createModuleLogger('open-work-counts')

/**
 * Repositories in one GraphQL request. Measured on 2026-12-27 with 247
 * repositories: 25 at a time in 10 requests took 1.7 s, 60 at a time in 3
 * requests 5.6 s. GitHub counts inside a request one after another.
 */
const REPOSITORIES_PER_REQUEST = 25

/** GraphQL requests on their way at once. GitHub allows 100. */
const REQUESTS_AT_ONCE = 10

const OPEN_WORK_QUERY = `query OpenWork($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      pushedAt
      issues(states: OPEN) { totalCount }
      pullRequests(states: OPEN) { totalCount }
    }
  }
}`

const openWorkNodeSchema = z.object({
  databaseId: z.number(),
  pushedAt: z.string().nullable(),
  issues: z.object({ totalCount: z.number() }),
  pullRequests: z.object({ totalCount: z.number() }),
})

/** GitHub answers 200 with `null` for a repository this token cannot count. */
const openWorkResponseSchema = z.object({
  data: z.object({ nodes: z.array(z.unknown()) }),
})

/** What GitHub counts for one repository right now. */
export interface OpenWorkCounts {
  issues: number
  pullRequests: number
  /** Last push, `null` without one. Newer than the catalog, which is cached for a day. */
  pushedAt: string | null
}

/**
 * Asks GitHub for the open issues and pull requests of repositories.
 *
 * Never rejects: a request that fails leaves its repositories out, and the
 * others are answered. Called by {@link loadPortfolio}.
 *
 * @param token - GitHub token of the signed-in user.
 * @param nodeIds - GraphQL ids (`node_id` of the REST API).
 * @returns The counts by GitHub's numeric repository id. A repository that is
 *   missing could not be counted; its number is unknown, not 0.
 * @example
 * await readOpenWorkCounts(token, ['R_kgDOGq0qMQ'])
 * // => { 1: { issues: 3, pullRequests: 0, pushedAt: '2026-12-20T09:00:00Z' } }
 */
export async function readOpenWorkCounts(
  token: string,
  nodeIds: readonly string[],
): Promise<Record<number, OpenWorkCounts>> {
  const api = createGitHubAxios({
    token,
    clearTokenCookieOnUnauthorized: false,
  })
  const countsById: Record<number, OpenWorkCounts> = {}

  await mapWithConcurrency(
    toRequests(nodeIds),
    REQUESTS_AT_ONCE,
    async (ids) => {
      try {
        const { data } = await api.post<unknown>('/graphql', {
          query: OPEN_WORK_QUERY,
          variables: { ids },
        })
        for (const node of openWorkResponseSchema.parse(data).data.nodes) {
          const counted = openWorkNodeSchema.safeParse(node)
          // One repository GitHub does not count takes no other with it
          if (!counted.success) continue
          const { databaseId, pushedAt, issues, pullRequests } = counted.data
          countsById[databaseId] = {
            issues: issues.totalCount,
            pullRequests: pullRequests.totalCount,
            pushedAt,
          }
        }
      } catch (error) {
        // The error itself holds the Authorization header: only its status is logged
        log.warn(
          {
            status: isAxiosError(error)
              ? (error.response?.status ?? null)
              : null,
            repositories: ids.length,
          },
          'GitHub did not count the open work of a batch',
        )
      }
    },
  )

  return countsById
}

/** Splits the ids into the lists of one request each. */
function toRequests(nodeIds: readonly string[]): string[][] {
  return Array.from(
    { length: Math.ceil(nodeIds.length / REPOSITORIES_PER_REQUEST) },
    (_, index) =>
      nodeIds.slice(
        index * REPOSITORIES_PER_REQUEST,
        (index + 1) * REPOSITORIES_PER_REQUEST,
      ),
  )
}
