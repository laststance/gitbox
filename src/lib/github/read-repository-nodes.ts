/**
 * Asks GitHub's GraphQL API about many repositories, in batches.
 */

import { isAxiosError } from 'axios'
import { z } from 'zod'

import { createGitHubAxios } from '@/lib/axios-github'
import { createModuleLogger } from '@/lib/logger'
import { mapWithConcurrency } from '@/lib/utils/map-with-concurrency'

const log = createModuleLogger('repository-nodes')

/**
 * GitHub answers 200 also when it could not read everything: what is missing
 * is `null`, and `errors` says where.
 */
const repositoryNodesSchema = z.object({
  data: z.object({ nodes: z.array(z.unknown()) }),
  errors: z
    .array(
      z.object({
        path: z.array(z.union([z.string(), z.number()])).nullish(),
      }),
    )
    .nullish(),
})

/** One question to GitHub about many repositories. */
export interface RepositoryQuery {
  /** What is asked, for the log: `open work`. */
  subject: string
  /** Takes `$ids: [ID!]!` and asks for `nodes(ids: $ids)`. */
  query: string
  /** What the query takes besides the ids. */
  variables?: Readonly<Record<string, string>>
  /** GitHub reads the repositories of one request one after another. */
  repositoriesPerRequest: number
  /**
   * Requests on their way at once. GitHub allows 100 for all of a user, and
   * more than one query can run at a time.
   */
  requestsAtOnce: number
}

/**
 * Sends a query for repositories and hands on each answer.
 *
 * Never rejects: a request that fails leaves its repositories out, and the
 * others are answered. Called by {@link readOpenWorkCounts},
 * {@link readDefaultBranches} and {@link readVigilFacts}.
 *
 * @param token - GitHub token of the signed-in user.
 * @param nodeIds - GraphQL ids (`node_id` of the REST API).
 * @param repositoryQuery - The query, and how it is split.
 * @param onNode - Gets the answer for one repository, `null` when GitHub gave
 *   none, and the paths inside it that GitHub could not read
 *   (`defaultBranchRef.target`; an empty one is the whole repository).
 * @example
 * await readRepositoryNodes(token, ['R_kgDOGq0qMQ'], OPEN_WORK, (node, failedPaths) => {})
 */
export async function readRepositoryNodes(
  token: string,
  nodeIds: readonly string[],
  {
    subject,
    query,
    variables,
    repositoriesPerRequest,
    requestsAtOnce,
  }: RepositoryQuery,
  onNode: (node: unknown, failedPaths: readonly string[]) => void,
): Promise<void> {
  const api = createGitHubAxios({
    token,
    clearTokenCookieOnUnauthorized: false,
  })
  const requests = Array.from(
    { length: Math.ceil(nodeIds.length / repositoriesPerRequest) },
    (_, index) =>
      nodeIds.slice(
        index * repositoriesPerRequest,
        (index + 1) * repositoriesPerRequest,
      ),
  )

  await mapWithConcurrency(requests, requestsAtOnce, async (ids) => {
    try {
      const answer = await api.post<unknown>('/graphql', {
        query,
        variables: { ...variables, ids },
      })
      const { data, errors } = repositoryNodesSchema.parse(answer.data)
      data.nodes.forEach((node, index) =>
        onNode(
          node,
          (errors ?? []).flatMap(({ path }) => {
            // An error without a place can be about any of them
            if (!path) return ['']
            // `['nodes', 3, 'defaultBranchRef', 'target']`
            return path[0] === 'nodes' && path[1] === index
              ? [path.slice(2).join('.')]
              : []
          }),
        ),
      )
    } catch (error) {
      // The error itself holds the Authorization header: only its status is logged
      log.warn(
        {
          subject,
          status: isAxiosError(error) ? (error.response?.status ?? null) : null,
          repositories: ids.length,
        },
        'GitHub did not answer for a batch of repositories',
      )
    }
  })
}
