/**
 * Asks GitHub what the page `/vigil` is about: the checks and workflow runs of
 * the last commit, the commits of 13 weeks, and the issues and pull requests
 * of people from outside.
 *
 * Three queries side by side and a fourth behind them. Measured on 2026-12-30
 * with 236 repositories, beside {@link readOpenWorkCounts} and
 * {@link readDefaultBranches}: 2.8 to 3.7 s for 55 requests and 55 of the
 * 5,000 points a user has in an hour.
 */

import { z } from 'zod'

import {
  PENDING_TOO_LONG_DAYS,
  VIGIL_WEEKS,
  type CheckFacts,
  type OutsideWorkFacts,
  type VigilFacts,
  type VigilFactsById,
} from '@/lib/portfolio/vigil'
import {
  countDaysAgo,
  readCommitFacts,
  type ReadHistory,
} from '@/lib/portfolio/vigil-commits'

import { commitAuthorSchema, toCi } from './default-branches'
import {
  readRepositoryNodes,
  type RepositoryQuery,
} from './read-repository-nodes'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * 9 at once for each of the three queries: with the 27 requests of
 * {@link loadPortfolio} that leaves room below the 100 GitHub allows a user.
 */
const REQUEST_SIZE = {
  repositoriesPerRequest: 25,
  requestsAtOnce: 9,
} as const satisfies Partial<RepositoryQuery>

/**
 * `statusCheckRollup` holds what a push or a pull request started, and what
 * other services report. A workflow that ran on a schedule or by hand is in
 * `checkSuites` alone.
 */
const CHECKS: RepositoryQuery = {
  ...REQUEST_SIZE,
  subject: 'checks and workflow runs',
  query: `query VigilChecks($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      defaultBranchRef {
        target {
          ... on Commit {
            statusCheckRollup {
              state
              contexts(first: 100) {
                totalCount
                nodes {
                  __typename
                  ... on CheckRun { name conclusion status startedAt }
                  ... on StatusContext { context state createdAt }
                }
              }
            }
            checkSuites(last: 20) {
              nodes {
                conclusion
                status
                createdAt
                workflowRun { event workflow { name } }
              }
            }
          }
        }
      }
    }
  }
}`,
}

const COMMITS: RepositoryQuery = {
  ...REQUEST_SIZE,
  subject: 'commits of 13 weeks',
  query: `query VigilCommits($ids: [ID!]!, $since: GitTimestamp!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      pushedAt
      defaultBranchRef {
        target {
          ... on Commit {
            history(first: 100, since: $since) {
              totalCount
              nodes {
                committedDate
                messageHeadline
                author { name email user { login } }
              }
            }
          }
        }
      }
    }
  }
}`,
}

const OPEN_WORK: RepositoryQuery = {
  ...REQUEST_SIZE,
  subject: 'open work with its authors',
  query: `query VigilOpenWork($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      databaseId
      issues(states: OPEN, first: 100, orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes { id createdAt authorAssociation author { login __typename } }
      }
      pullRequests(states: OPEN, first: 100, orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes { authorAssociation author { login __typename } }
      }
    }
  }
}`,
}

/**
 * Asked for the issues of outsiders only. The comments of every issue in
 * {@link OPEN_WORK} cost 127 points for one page, these cost 1.
 */
const REPLIES: RepositoryQuery = {
  ...REQUEST_SIZE,
  repositoriesPerRequest: 100,
  subject: 'replies to issues',
  query: `query VigilReplies($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Issue {
      id
      comments(first: 100) { nodes { authorAssociation } }
    }
  }
}`,
}

/** Conclusions of a check or a workflow run that failed. */
const FAILED_CONCLUSIONS: ReadonlySet<string | null> = new Set([
  'FAILURE',
  'TIMED_OUT',
  'STARTUP_FAILURE',
])

/** The event of the workflows GitHub starts itself, like the updates of Dependabot. */
const AUTOMATION_EVENT = 'dynamic'

/** Who may answer for a repository. Anybody else is an outsider. */
const MAINTAINER_ASSOCIATIONS: ReadonlySet<string> = new Set([
  'OWNER',
  'MEMBER',
  'COLLABORATOR',
])

const checkSchema = z.discriminatedUnion('__typename', [
  z.object({
    __typename: z.literal('CheckRun'),
    name: z.string(),
    conclusion: z.string().nullable(),
    status: z.string(),
    startedAt: z.string().nullable(),
  }),
  z.object({
    __typename: z.literal('StatusContext'),
    context: z.string(),
    state: z.string(),
    createdAt: z.string(),
  }),
])

const checkedCommitSchema = z.object({
  statusCheckRollup: z
    .object({
      state: z.string(),
      contexts: z.object({
        totalCount: z.number(),
        nodes: z.array(checkSchema),
      }),
    })
    .nullable(),
  checkSuites: z
    .object({
      nodes: z.array(
        z.object({
          conclusion: z.string().nullable(),
          status: z.string(),
          createdAt: z.string(),
          /** `null` for the checks of another service. */
          workflowRun: z
            .object({
              event: z.string(),
              workflow: z.object({ name: z.string() }),
            })
            .nullable(),
        }),
      ),
    })
    .nullable(),
})
type CheckedCommit = z.infer<typeof checkedCommitSchema>

const checksNodeSchema = z.object({
  databaseId: z.number(),
  /** `null` for a repository without a commit. */
  defaultBranchRef: z.object({ target: checkedCommitSchema }).nullable(),
})

const commitsNodeSchema = z.object({
  databaseId: z.number(),
  pushedAt: z.string().nullable(),
  defaultBranchRef: z
    .object({
      target: z.object({
        history: z.object({
          totalCount: z.number(),
          nodes: z.array(
            z.object({
              committedDate: z.string(),
              messageHeadline: z.string(),
              author: commitAuthorSchema,
            }),
          ),
        }),
      }),
    })
    .nullable(),
})

const authoredSchema = z.object({
  authorAssociation: z.string(),
  /** `null` when the account was deleted. */
  author: z.object({ login: z.string(), __typename: z.string() }).nullable(),
})

const openWorkNodeSchema = z.object({
  databaseId: z.number(),
  issues: z.object({
    nodes: z.array(
      authoredSchema.extend({ id: z.string(), createdAt: z.string() }),
    ),
  }),
  pullRequests: z.object({ nodes: z.array(authoredSchema) }),
})

const repliesNodeSchema = z.object({
  id: z.string(),
  comments: z.object({
    nodes: z.array(z.object({ authorAssociation: z.string() })),
  }),
})

/** A repository of the page, and the id GraphQL knows it by. */
interface AskedRepository {
  /** GitHub's numeric id. */
  id: number
  /** `undefined` for one the catalog names without it: nothing can be asked. */
  nodeId: string | undefined
}

/**
 * Asks GitHub what {@link buildVigilLanes} decides by.
 *
 * Never rejects. Every repository has an entry in the answer, and a part that
 * GitHub did not give, or gave with an error, is `unavailable` in it: nothing
 * may read a missing answer as "No CI" or as "nobody is waiting". Called by
 * {@link loadVigil}.
 *
 * @param token - GitHub token of the signed-in user.
 * @param repositories - The repositories of the page.
 * @param now - When the page began to load, in milliseconds.
 * @returns The facts by GitHub's numeric repository id.
 * @example
 * const factsById = await readVigilFacts(token, [{ id: 7, nodeId: 'R_kgDOGq0qMQ' }], Date.now())
 * factsById[7]?.checks // => { status: 'known', ci: 'passing', checkCount: 4, … }
 */
export async function readVigilFacts(
  token: string,
  repositories: readonly AskedRepository[],
  now: number,
): Promise<VigilFactsById> {
  const nodeIds = repositories.flatMap(({ nodeId }) => (nodeId ? [nodeId] : []))
  const [checksById, historyById, openWorkById] = await Promise.all([
    readChecks(token, nodeIds, now),
    readHistories(token, nodeIds, now),
    readOutsideWork(token, nodeIds, now),
  ])
  const commitsById = readCommitFacts(historyById, now)

  return Object.fromEntries(
    repositories.map(({ id }): [number, VigilFacts] => [
      id,
      {
        checks: toAnswer(checksById.get(id)),
        openWork: toAnswer(openWorkById.get(id)),
        commits: toAnswer(commitsById.get(id)),
      },
    ]),
  )
}

/** A part as the page gets it: with its facts, or without an answer. */
function toAnswer<Facts extends object>(
  facts: Facts | undefined,
): { status: 'unavailable' } | ({ status: 'known' } & Facts) {
  return facts ? { status: 'known', ...facts } : { status: 'unavailable' }
}

async function readChecks(
  token: string,
  nodeIds: readonly string[],
  now: number,
): Promise<ReadonlyMap<number, CheckFacts>> {
  const checksById = new Map<number, CheckFacts>()
  await readRepositoryNodes(token, nodeIds, CHECKS, (node, failedPaths) => {
    const read = checksNodeSchema.safeParse(node)
    // `null` is an answer ("No CI") only where nothing failed
    if (!read.success || failedPaths.length > 0) return
    const { databaseId, defaultBranchRef } = read.data
    checksById.set(databaseId, toCheckFacts(defaultBranchRef?.target, now))
  })
  return checksById
}

/** `undefined` stands for a repository without a commit: nothing checks it. */
function toCheckFacts(
  commit: CheckedCommit | undefined,
  now: number,
): CheckFacts {
  const rollup = commit?.statusCheckRollup
  const checks = (rollup?.contexts.nodes ?? []).map((check) =>
    check.__typename === 'CheckRun'
      ? {
          name: check.name,
          hasFailed: FAILED_CONCLUSIONS.has(check.conclusion),
          pendingSince: check.status === 'COMPLETED' ? null : check.startedAt,
        }
      : {
          name: check.context,
          hasFailed: check.state === 'FAILURE' || check.state === 'ERROR',
          pendingSince:
            check.state === 'PENDING' || check.state === 'EXPECTED'
              ? check.createdAt
              : null,
        },
  )
  const failedRuns = findNewestRuns(commit).filter(({ conclusion }) =>
    FAILED_CONCLUSIONS.has(conclusion),
  )

  return {
    ci: rollup ? toCi(rollup.state) : 'none',
    checkCount: rollup?.contexts.totalCount ?? 0,
    failingChecks: checks
      .filter(({ hasFailed }) => hasFailed)
      .map(({ name }) => name),
    failingWorkflows: failedRuns
      .filter(({ event }) => event !== AUTOMATION_EVENT)
      .map(({ name, event }) => ({ name, event })),
    failingAutomation: failedRuns
      .filter(({ event }) => event === AUTOMATION_EVENT)
      .map(({ name, createdAt }) => ({
        name,
        daysAgo: countDaysAgo(createdAt, now),
      }))
      .sort((first, second) => second.daysAgo - first.daysAgo),
    pendingCheck:
      checks
        .flatMap(({ name, pendingSince }) =>
          pendingSince
            ? [{ name, daysAgo: countDaysAgo(pendingSince, now) }]
            : [],
        )
        .filter(({ daysAgo }) => daysAgo >= PENDING_TOO_LONG_DAYS)
        .sort((first, second) => second.daysAgo - first.daysAgo)[0] ?? null,
  }
}

/** One completed run of a workflow. */
interface WorkflowRun {
  name: string
  event: string
  conclusion: string | null
  createdAt: string
}

/**
 * The newest completed run of each workflow, by its name: a run that failed
 * says nothing once a later one has passed. Found by date, because GitHub's
 * list is not always in the order of it.
 */
function findNewestRuns(commit: CheckedCommit | undefined): WorkflowRun[] {
  const newestByName = new Map<string, WorkflowRun>()
  for (const suite of commit?.checkSuites?.nodes ?? []) {
    const { workflowRun, conclusion, status, createdAt } = suite
    if (!workflowRun || status !== 'COMPLETED') continue
    const { name } = workflowRun.workflow
    const known = newestByName.get(name)
    if (known && Date.parse(known.createdAt) > Date.parse(createdAt)) continue
    newestByName.set(name, {
      name,
      event: workflowRun.event,
      conclusion,
      createdAt,
    })
  }
  return [...newestByName.values()]
}

async function readHistories(
  token: string,
  nodeIds: readonly string[],
  now: number,
): Promise<ReadonlyMap<number, ReadHistory>> {
  const historyById = new Map<number, ReadHistory>()
  const since = new Date(now - VIGIL_WEEKS * 7 * DAY_MS).toISOString()
  await readRepositoryNodes(
    token,
    nodeIds,
    { ...COMMITS, variables: { since } },
    (node, failedPaths) => {
      const read = commitsNodeSchema.safeParse(node)
      if (!read.success || failedPaths.length > 0) return
      const { databaseId, pushedAt, defaultBranchRef } = read.data
      const history = defaultBranchRef?.target.history
      historyById.set(databaseId, {
        pushedAt,
        commits: history?.nodes ?? null,
        commitCount: history?.totalCount ?? 0,
      })
    },
  )
  return historyById
}

type AuthoredWork = z.infer<typeof authoredSchema>

/** Whether an issue or a pull request came from outside, and not from a bot. */
function isFromOutsider({ author, authorAssociation }: AuthoredWork): boolean {
  return (
    author !== null &&
    author.__typename !== 'Bot' &&
    !MAINTAINER_ASSOCIATIONS.has(authorAssociation)
  )
}

async function readOutsideWork(
  token: string,
  nodeIds: readonly string[],
  now: number,
): Promise<ReadonlyMap<number, OutsideWorkFacts>> {
  const workById = new Map<
    number,
    {
      issues: { id: string; createdAt: string; author: string }[]
      outsidePullRequestCount: number
    }
  >()
  await readRepositoryNodes(token, nodeIds, OPEN_WORK, (node, failedPaths) => {
    const read = openWorkNodeSchema.safeParse(node)
    if (!read.success || failedPaths.length > 0) return
    const { databaseId, issues, pullRequests } = read.data
    workById.set(databaseId, {
      issues: issues.nodes.flatMap((issue) =>
        issue.author && isFromOutsider(issue)
          ? [
              {
                id: issue.id,
                createdAt: issue.createdAt,
                author: issue.author.login,
              },
            ]
          : [],
      ),
      outsidePullRequestCount: pullRequests.nodes.filter(isFromOutsider).length,
    })
  })

  const isAnsweredByIssueId = await readReplies(
    token,
    [...workById.values()].flatMap(({ issues }) => issues.map(({ id }) => id)),
  )
  const factsById = new Map<number, OutsideWorkFacts>()
  for (const [id, { issues, outsidePullRequestCount }] of workById) {
    // Whether somebody waits in one of them, nobody knows
    if (issues.some((issue) => !isAnsweredByIssueId.has(issue.id))) continue
    const unanswered = issues
      .filter((issue) => !isAnsweredByIssueId.get(issue.id))
      .map(({ author, createdAt }) => ({
        author,
        daysAgo: countDaysAgo(createdAt, now),
      }))
      .sort((first, second) => second.daysAgo - first.daysAgo)
    factsById.set(id, {
      unansweredIssueCount: unanswered.length,
      oldestUnanswered: unanswered[0] ?? null,
      outsidePullRequestCount,
    })
  }
  return factsById
}

/** Whether a maintainer has commented, by issue. One GitHub left out is missing. */
async function readReplies(
  token: string,
  issueIds: readonly string[],
): Promise<ReadonlyMap<string, boolean>> {
  const isAnsweredById = new Map<string, boolean>()
  await readRepositoryNodes(token, issueIds, REPLIES, (node, failedPaths) => {
    const read = repliesNodeSchema.safeParse(node)
    if (!read.success || failedPaths.length > 0) return
    isAnsweredById.set(
      read.data.id,
      read.data.comments.nodes.some(({ authorAssociation }) =>
        MAINTAINER_ASSOCIATIONS.has(authorAssociation),
      ),
    )
  })
  return isAnsweredById
}
