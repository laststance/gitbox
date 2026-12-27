/**
 * Counts the open issues and the open pull requests of many repositories.
 *
 * GitHub's REST list of repositories has one number for both together
 * (`open_issues_count`), so the two are asked for with GraphQL. That takes
 * seconds for a large account: {@link loadPortfolio} starts this after the
 * list is known and does not wait for it.
 */

import { z } from 'zod'

import {
  readRepositoryNodes,
  type RepositoryQuery,
} from './read-repository-nodes'

/**
 * Measured on 2026-12-27 with 247 repositories: 25 at a time in 10 requests
 * took 1.7 s, 60 at a time in 3 requests 5.6 s.
 */
const OPEN_WORK: RepositoryQuery = {
  subject: 'open work',
  query: `query OpenWork($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      pushedAt
      issues(states: OPEN) { totalCount }
      pullRequests(states: OPEN) { totalCount }
    }
  }
}`,
  repositoriesPerRequest: 25,
  requestsAtOnce: 10,
}

const openWorkNodeSchema = z.object({
  databaseId: z.number(),
  pushedAt: z.string().nullable(),
  issues: z.object({ totalCount: z.number() }),
  pullRequests: z.object({ totalCount: z.number() }),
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
  const countsById: Record<number, OpenWorkCounts> = {}
  await readRepositoryNodes(token, nodeIds, OPEN_WORK, (node) => {
    const counted = openWorkNodeSchema.safeParse(node)
    // One repository GitHub does not count takes no other with it
    if (!counted.success) return
    const { databaseId, pushedAt, issues, pullRequests } = counted.data
    countsById[databaseId] = {
      issues: issues.totalCount,
      pullRequests: pullRequests.totalCount,
      pushedAt,
    }
  })
  return countsById
}
