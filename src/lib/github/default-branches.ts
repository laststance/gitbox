/**
 * Reads the default branch of many repositories: what CI says about its last
 * commit, and when a person last committed to it.
 *
 * A query of its own beside {@link readOpenWorkCounts}. Both in one took 4.0
 * to 4.6 s for 247 repositories, side by side they take 1.4 and 1.6 s
 * (2026-12-28).
 */

import { z } from 'zod'

import {
  HUMAN_COMMIT_SEARCH_DEPTH,
  type Ci,
  type LastHumanCommit,
} from '@/lib/portfolio/model'

import {
  readRepositoryNodes,
  type RepositoryQuery,
} from './read-repository-nodes'

/**
 * Measured on 2026-12-28 with 247 repositories, beside the counts: 15 at a
 * time in 17 requests took 1.6 s, 25 at a time in 10 requests 2.2 s. 10 at a
 * time in 25 requests took 1.4 s, and three pages opened together would have
 * been over the 100 requests GitHub allows at once.
 */
const DEFAULT_BRANCHES: RepositoryQuery = {
  subject: 'default branches',
  query: `query DefaultBranches($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      defaultBranchRef {
        target {
          ... on Commit {
            statusCheckRollup { state }
            history(first: ${HUMAN_COMMIT_SEARCH_DEPTH}) {
              nodes {
                committedDate
                author { name email user { login } }
              }
            }
          }
        }
      }
    }
  }
}`,
  repositoriesPerRequest: 15,
  requestsAtOnce: 17,
}

/** Path of the answer about CI. GitHub can refuse it and give the rest. */
const CI_PATH = 'defaultBranchRef.target.statusCheckRollup'

/** Who wrote a commit, as GitHub's `GitActor` says it. `null` when it does not. */
export const commitAuthorSchema = z
  .object({
    name: z.string().nullish(),
    email: z.string().nullish(),
    user: z.object({ login: z.string() }).nullish(),
  })
  .nullish()

const defaultBranchNodeSchema = z.object({
  databaseId: z.number(),
  /** `null` for a repository without a commit. */
  defaultBranchRef: z
    .object({
      target: z.object({
        statusCheckRollup: z.object({ state: z.string() }).nullable(),
        history: z.object({
          nodes: z.array(
            z
              .object({ committedDate: z.string(), author: commitAuthorSchema })
              // One commit GitHub could not read does not hide failing CI
              .nullable(),
          ),
        }),
      }),
    })
    .nullable(),
})

/** One commit as the query asks for it, `null` when GitHub could not read it. */
type Commit = NonNullable<
  z.infer<typeof defaultBranchNodeSchema>['defaultBranchRef']
>['target']['history']['nodes'][number]

/** What GitHub says about the default branch of one repository right now. */
export interface DefaultBranchFacts {
  ci: Ci
  /** Without its age: that depends on when the page was loaded. */
  lastHumanCommit:
    | { status: 'found'; at: string }
    | Exclude<LastHumanCommit, { status: 'found' }>
}

/**
 * Asks GitHub for CI and the last human commit of repositories.
 *
 * Never rejects: what GitHub does not answer is left out, and a repository
 * whose checks this token may not read has `ci: 'unavailable'`. Called by
 * {@link loadPortfolio}.
 *
 * @param token - GitHub token of the signed-in user.
 * @param nodeIds - GraphQL ids (`node_id` of the REST API).
 * @returns The facts by GitHub's numeric repository id.
 * @example
 * await readDefaultBranches(token, ['R_kgDOGq0qMQ'])
 * // => { 1: { ci: 'failing', lastHumanCommit: { status: 'found', at: '2026-04-20T09:00:00Z' } } }
 */
export async function readDefaultBranches(
  token: string,
  nodeIds: readonly string[],
): Promise<Record<number, DefaultBranchFacts>> {
  const factsById: Record<number, DefaultBranchFacts> = {}
  await readRepositoryNodes(
    token,
    nodeIds,
    DEFAULT_BRANCHES,
    (node, failedPaths) => {
      const read = defaultBranchNodeSchema.safeParse(node)
      if (!read.success) return
      const { databaseId, defaultBranchRef } = read.data
      // `null` is an answer (no commit, no CI) only where nothing failed
      if (!defaultBranchRef && failedPaths.length > 0) return
      const { statusCheckRollup, history } = defaultBranchRef?.target ?? {}
      const isCiRefused = failedPaths.some(
        (path) => path === '' || path.startsWith(CI_PATH),
      )
      factsById[databaseId] = {
        ci: statusCheckRollup
          ? toCi(statusCheckRollup.state)
          : isCiRefused
            ? 'unavailable'
            : 'none',
        lastHumanCommit: findLastHumanCommit(history?.nodes ?? []),
      }
    },
  )
  return factsById
}

/** Looks through the commits of a branch, the newest first. */
function findLastHumanCommit(
  commits: readonly Commit[],
): DefaultBranchFacts['lastHumanCommit'] {
  if (commits.length === 0) return { status: 'no-commits' }
  // One without an author may be a person's, so the search ends there
  const newest = commits.find(
    (commit) => !commit?.author || !isBot(commit.author),
  )
  if (newest === undefined) return { status: 'not-found' }
  return newest?.author
    ? { status: 'found', at: newest.committedDate }
    : { status: 'unavailable' }
}

/**
 * Turns GitHub's `StatusState` into the word of the pages. Called by
 * {@link readDefaultBranches} and {@link readVigilFacts}.
 *
 * @param state - `statusCheckRollup.state`.
 * @returns The state of CI. `unavailable` for one GitHub adds later, which
 *   nobody can name here.
 * @example
 * toCi('ERROR') // => 'failing'
 */
export function toCi(state: string): Ci {
  switch (state) {
    case 'FAILURE':
    case 'ERROR':
      return 'failing'
    case 'PENDING':
    case 'EXPECTED':
      return 'pending'
    case 'SUCCESS':
      return 'passing'
    default:
      return 'unavailable'
  }
}

/** GitHub ends the name, the login and the address of an app with this. */
const BOT_MARK = '[bot]'

/** Addresses GitHub's guides gave a workflow that commits without that mark. */
const WORKFLOW_EMAILS: ReadonlySet<string> = new Set([
  'action@github.com',
  'actions@github.com',
  'github-actions@github.com',
])

/**
 * Whether a commit was written by a bot. The address counts too: an agent can
 * sign as `Devin AI` with `…+devin-ai-integration[bot]@users.noreply.github.com`.
 * A pull request of a bot that a person squashes stays a commit of the bot; the
 * merge commit of a person is one of a person.
 *
 * Called by {@link readDefaultBranches} and {@link readCommitFacts}.
 *
 * @param author - Name, address and login of the author.
 * @returns Whether a bot wrote it.
 * @example
 * isBot({ name: 'dependabot[bot]' }) // => true
 */
export function isBot({
  name,
  email,
  user,
}: NonNullable<z.infer<typeof commitAuthorSchema>>): boolean {
  return (
    [name, user?.login, email?.split('@')[0]].some((text) =>
      text?.endsWith(BOT_MARK),
    ) || WORKFLOW_EMAILS.has(email ?? '')
  )
}
