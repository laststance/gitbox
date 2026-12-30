/**
 * Unit Tests: what GitHub says for the page `/vigil`
 *
 * A run that failed counts until a later one of its workflow has passed, only
 * people from outside wait, and a part GitHub did not answer is `unavailable`
 * and never "No CI" or "nobody".
 *
 * @see src/lib/github/vigil-facts.ts
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import type * as GitHubApi from '@/lib/github/github-api'
import { readVigilFacts } from '@/lib/github/vigil-facts'
import type { VigilFacts } from '@/lib/portfolio/vigil'

const { answers, sent } = vi.hoisted(() => ({
  /** What GitHub answers to a query, by its name. */
  answers: new Map<
    string,
    (variables: { ids: string[]; since?: string }) => unknown
  >(),
  sent: [] as { name: string; variables: { ids: string[]; since?: string } }[],
}))
vi.mock('@/lib/github/github-api', async (importOriginal) => ({
  ...(await importOriginal<typeof GitHubApi>()),
  fetchGitHub: async (
    _token: string,
    _path: string,
    body: { query: string; variables: { ids: string[]; since?: string } },
  ) => {
    const name = /^query (\w+)/.exec(body.query)?.[1] ?? ''
    sent.push({ name, variables: body.variables })
    return answers.get(name)?.(body.variables)
  },
}))
vi.mock('@/lib/logger', () => ({
  createModuleLogger: () => ({ warn: vi.fn() }),
}))

const NOW = Date.parse('2026-12-30T12:00:00Z')
const DAY_MS = 86_400_000
const daysBefore = (days: number): string =>
  new Date(NOW - days * DAY_MS).toISOString()

/** The checks and the workflow runs of a last commit. */
interface BranchAnswer {
  statusCheckRollup: object | null
  checkSuites: { nodes: object[] }
}
const PASSING: BranchAnswer = {
  statusCheckRollup: {
    state: 'SUCCESS',
    contexts: {
      totalCount: 1,
      nodes: [
        {
          __typename: 'CheckRun',
          name: 'lint',
          conclusion: 'SUCCESS',
          status: 'COMPLETED',
          startedAt: daysBefore(1),
        },
      ],
    },
  },
  checkSuites: { nodes: [] },
}

/** Lets GitHub answer one query about the repository 7, `R_7`. */
const answerChecks = (target: BranchAnswer | null, errors?: object[]): void => {
  answers.set('VigilChecks', () => ({
    data: {
      nodes: [{ databaseId: 7, defaultBranchRef: target && { target } }],
    },
    errors,
  }))
}
const answerOpenWork = (
  issues: object[],
  pullRequests: object[] = [],
): void => {
  answers.set('VigilOpenWork', () => ({
    data: {
      nodes: [
        {
          databaseId: 7,
          issues: { nodes: issues },
          pullRequests: { nodes: pullRequests },
        },
      ],
    },
  }))
}

/** One run of a workflow, as `checkSuites` lists it. */
const buildRun = (
  name: string,
  conclusion: string | null,
  daysAgo: number,
  event = 'push',
): object => ({
  conclusion,
  status: conclusion === null ? 'IN_PROGRESS' : 'COMPLETED',
  createdAt: daysBefore(daysAgo),
  workflowRun: { event, workflow: { name } },
})

async function readOne(): Promise<VigilFacts> {
  const factsById = await readVigilFacts(
    'fake-token',
    [{ id: 7, nodeId: 'R_7' }],
    NOW,
  )
  const facts = factsById[7]
  if (!facts) throw new Error('No facts')
  return facts
}

beforeEach(() => {
  answers.clear()
  sent.length = 0
  answerChecks(PASSING)
  answerOpenWork([])
  answers.set('VigilCommits', () => ({
    data: {
      nodes: [
        {
          databaseId: 7,
          pushedAt: daysBefore(4),
          defaultBranchRef: {
            target: {
              history: {
                totalCount: 1,
                nodes: [
                  {
                    committedDate: daysBefore(4),
                    messageHeadline: 'feat: add a page',
                    author: {
                      name: 'Octo Cat',
                      email: 'octocat@example.com',
                      user: { login: 'octocat' },
                    },
                  },
                ],
              },
            },
          },
        },
      ],
    },
  }))
})

describe('workflow runs', () => {
  // Value: protects=a run that failed says nothing once a later one has passed; fails_when=any failed run of the last 20 counts, as in Vigil (5 of 7 repositories); why_new=new query; seam=the answer of GitHub; no_claim=whether GitHub lists the run
  test('that failed do not count once a later run of the workflow has passed', async () => {
    answerChecks({
      ...PASSING,
      checkSuites: {
        nodes: [
          buildRun('E2E', 'FAILURE', 3),
          buildRun('E2E', 'SUCCESS', 1, 'schedule'),
          buildRun('Build', 'FAILURE', 2),
        ],
      },
    })
    expect((await readOne()).checks).toMatchObject({
      failingWorkflows: [{ name: 'Build', event: 'push' }],
    })
  })

  // Value: protects=the newest run is found by date; fails_when=the last of the list is taken: one real repository has them in another order; why_new=as above; seam=as above; no_claim=none beyond protects
  test('are compared by date, not by their place in the list', async () => {
    answerChecks({
      ...PASSING,
      checkSuites: {
        nodes: [
          buildRun('E2E', 'SUCCESS', 1, 'schedule'),
          buildRun('E2E', 'FAILURE', 3, 'schedule'),
        ],
      },
    })
    expect((await readOne()).checks).toMatchObject({ failingWorkflows: [] })
  })

  // Value: protects=a run that is still going hides no failure, and a cancelled one is none; fails_when=it counts as the newest; why_new=as above; seam=as above; no_claim=none beyond protects
  test('that are still going leave the one before in place', async () => {
    answerChecks({
      ...PASSING,
      checkSuites: {
        nodes: [
          buildRun('E2E', 'TIMED_OUT', 3, 'schedule'),
          buildRun('E2E', null, 0, 'schedule'),
          buildRun('Docs', 'STARTUP_FAILURE', 1, 'workflow_dispatch'),
          buildRun('Deploy', 'CANCELLED', 1),
        ],
      },
    })
    expect((await readOne()).checks).toMatchObject({
      failingWorkflows: [
        { name: 'E2E', event: 'schedule' },
        { name: 'Docs', event: 'workflow_dispatch' },
      ],
    })
  })

  // Value: protects=an automation of GitHub that failed is told from a build, with its age, the oldest first; fails_when=it makes the build red; why_new=as above; seam=as above; no_claim=none beyond protects
  test('GitHub started itself are listed apart, with their age', async () => {
    answerChecks({
      ...PASSING,
      checkSuites: {
        nodes: [
          buildRun('CodeQL', 'FAILURE', 2, 'dynamic'),
          buildRun('Dependabot Updates', 'FAILURE', 14, 'dynamic'),
          // The checks of another service: the rollup has them
          {
            conclusion: 'FAILURE',
            status: 'COMPLETED',
            createdAt: daysBefore(1),
            workflowRun: null,
          },
        ],
      },
    })
    expect((await readOne()).checks).toMatchObject({
      failingWorkflows: [],
      failingAutomation: [
        { name: 'Dependabot Updates', daysAgo: 14 },
        { name: 'CodeQL', daysAgo: 2 },
      ],
    })
  })
})

describe('checks of the last commit', () => {
  // Value: protects=failed checks of Actions and of other services are named and counted against all checks; fails_when=a status is dropped, or the count is of those that were read; why_new=new query; seam=the answer of GitHub; no_claim=none beyond protects
  test('that failed are named, a status of another service too', async () => {
    answerChecks({
      statusCheckRollup: {
        state: 'FAILURE',
        contexts: {
          totalCount: 120,
          nodes: [
            {
              __typename: 'CheckRun',
              name: 'lint',
              conclusion: 'FAILURE',
              status: 'COMPLETED',
              startedAt: daysBefore(1),
            },
            {
              __typename: 'CheckRun',
              name: 'docs',
              conclusion: 'SKIPPED',
              status: 'COMPLETED',
              startedAt: null,
            },
            {
              __typename: 'StatusContext',
              context: 'ci/deploy',
              state: 'ERROR',
              createdAt: daysBefore(1),
            },
          ],
        },
      },
      checkSuites: { nodes: [] },
    })
    expect((await readOne()).checks).toMatchObject({
      ci: 'failing',
      checkCount: 120,
      failingChecks: ['lint', 'ci/deploy'],
    })
  })

  // Value: protects=a check that hangs is told from one that runs: 2 days; fails_when=the limit moves, a check without a time counts, or the youngest is named; why_new=as above; seam=as above; no_claim=none beyond protects
  test.each([
    { pendingDays: [1.9], pendingCheck: null },
    { pendingDays: [2], pendingCheck: { name: 'check 1', daysAgo: 2 } },
    {
      pendingDays: [3, 284, 5],
      pendingCheck: { name: 'check 2', daysAgo: 284 },
    },
    { pendingDays: [null], pendingCheck: null },
  ])(
    'pending for $pendingDays days: $pendingCheck',
    async ({ pendingDays, pendingCheck }) => {
      answerChecks({
        statusCheckRollup: {
          state: 'PENDING',
          contexts: {
            totalCount: pendingDays.length,
            nodes: pendingDays.map((days, index) =>
              index === 1
                ? {
                    __typename: 'StatusContext',
                    context: `check ${index + 1}`,
                    state: 'PENDING',
                    createdAt: daysBefore(days ?? 0),
                  }
                : {
                    __typename: 'CheckRun',
                    name: `check ${index + 1}`,
                    conclusion: null,
                    status: 'QUEUED',
                    startedAt: days === null ? null : daysBefore(days),
                  },
            ),
          },
        },
        checkSuites: { nodes: [] },
      })
      expect((await readOne()).checks).toMatchObject({
        ci: 'pending',
        pendingCheck,
      })
    },
  )

  // Value: protects="No CI" is said only where GitHub said it: not after an error, not for a repository it left out; fails_when=a missing answer is read as an answer; why_new=as above; seam=as above; no_claim=none beyond protects
  test('are "No CI" without an error, and unavailable with one', async () => {
    const withoutCi = { statusCheckRollup: null, checkSuites: { nodes: [] } }
    answerChecks(withoutCi)
    expect((await readOne()).checks).toMatchObject({
      status: 'known',
      ci: 'none',
    })

    answerChecks(withoutCi, [
      {
        path: ['nodes', 0, 'defaultBranchRef', 'target', 'statusCheckRollup'],
      },
    ])
    expect((await readOne()).checks).toEqual({ status: 'unavailable' })
  })
})

describe('issues and pull requests', () => {
  const byOutsider = { login: 'octocat', __typename: 'User' }

  // Value: protects=who waits: a person from outside whom no maintainer has answered; fails_when=a bot, a member or an answered issue counts, or the youngest is named; why_new=new query; seam=the answer of GitHub; no_claim=whether the answer was one to the question
  test('of outsiders wait until a maintainer has commented', async () => {
    // Arrange
    answerOpenWork(
      [
        {
          id: 'I_answered',
          createdAt: daysBefore(900),
          authorAssociation: 'NONE',
          author: byOutsider,
        },
        {
          id: 'I_talk',
          createdAt: daysBefore(857),
          authorAssociation: 'CONTRIBUTOR',
          author: { login: 'visitor', __typename: 'User' },
        },
        {
          id: 'I_young',
          createdAt: daysBefore(3),
          authorAssociation: 'NONE',
          author: byOutsider,
        },
        {
          id: 'I_member',
          createdAt: daysBefore(950),
          authorAssociation: 'MEMBER',
          author: { login: 'colleague', __typename: 'User' },
        },
        {
          id: 'I_deleted',
          createdAt: daysBefore(950),
          authorAssociation: 'NONE',
          author: null,
        },
      ],
      [
        { authorAssociation: 'FIRST_TIME_CONTRIBUTOR', author: byOutsider },
        {
          authorAssociation: 'NONE',
          author: { login: 'dependabot', __typename: 'Bot' },
        },
        { authorAssociation: 'OWNER', author: byOutsider },
      ],
    )
    const commentsOf: Record<string, string[]> = {
      I_answered: ['NONE', 'COLLABORATOR'],
      I_talk: ['NONE'],
      I_young: [],
    }
    answers.set('VigilReplies', ({ ids }) => ({
      data: {
        nodes: ids.map((id) => ({
          id,
          comments: {
            nodes: commentsOf[id]?.map((authorAssociation) => ({
              authorAssociation,
            })),
          },
        })),
      },
    }))

    // Act
    const { openWork } = await readOne()

    // Assert: only the issues of outsiders were asked about
    expect(openWork).toEqual({
      status: 'known',
      unansweredIssueCount: 2,
      oldestUnanswered: { author: 'visitor', daysAgo: 857 },
      outsidePullRequestCount: 1,
    })
    expect(
      sent.find(({ name }) => name === 'VigilReplies')?.variables.ids,
    ).toEqual(['I_answered', 'I_talk', 'I_young'])
  })

  // Value: protects=nobody is said to wait, or not to, when the replies are missing; fails_when=an issue without an answer from GitHub counts as unanswered; why_new=as above; seam=as above; no_claim=none beyond protects
  test('are unavailable when GitHub does not give the replies', async () => {
    answerOpenWork([
      {
        id: 'I_1',
        createdAt: daysBefore(5),
        authorAssociation: 'NONE',
        author: byOutsider,
      },
    ])
    answers.set('VigilReplies', () => ({
      data: { nodes: [null] },
      errors: [{ path: ['nodes', 0] }],
    }))
    expect((await readOne()).openWork).toEqual({ status: 'unavailable' })
  })

  // Value: protects=no request is spent on replies when no outsider has an issue open; fails_when=an empty request is sent; why_new=as above; seam=as above; no_claim=none beyond protects
  test('without an outsider ask for no replies', async () => {
    expect((await readOne()).openWork).toMatchObject({
      unansweredIssueCount: 0,
    })
    expect(sent.map(({ name }) => name).sort()).toEqual([
      'VigilChecks',
      'VigilCommits',
      'VigilOpenWork',
    ])
  })
})

describe('all repositories', () => {
  // Value: protects=one failing query leaves the two others in place, and every repository keeps an entry; fails_when=it takes the page down or the repository out of the answer; why_new=new load; seam=GitHub answers 200 with an error, or not at all; no_claim=none beyond protects
  test.each([
    { name: 'VigilChecks', part: 'checks' },
    { name: 'VigilCommits', part: 'commits' },
    { name: 'VigilOpenWork', part: 'openWork' },
  ] as const)(
    'keep the other answers when $name fails',
    async ({ name, part }) => {
      answers.set(name, () => {
        throw new Error('502')
      })
      const facts = await readOne()
      expect(facts[part]).toEqual({ status: 'unavailable' })
      expect(
        Object.values(facts).filter(({ status }) => status === 'known'),
      ).toHaveLength(2)
    },
  )

  // Value: protects=a repository GitHub's list names without an id for GraphQL is said to be unanswered; fails_when=it is missing or asked for as undefined; why_new=node_id is optional in the catalog; seam=as above; no_claim=none beyond protects
  test('without an id for GraphQL are not asked about and stay unanswered', async () => {
    const factsById = await readVigilFacts(
      'fake-token',
      [{ id: 8, nodeId: undefined }],
      NOW,
    )
    expect(factsById[8]?.checks).toEqual({ status: 'unavailable' })
    expect(sent).toEqual([])
  })

  // Value: protects=the limits GitHub sets: 100 requests at once for a user, of which the portfolio takes 27; fails_when=a batch gets smaller or more run at once; why_new=new queries; seam=the requests are held; no_claim=how long GitHub takes
  test('are asked for in at most 27 requests at once, 25 in each, and 13 weeks back', async () => {
    // Arrange: 250 repositories, more than the 224 of the real account
    let waiting = 0
    let mostAtOnce = 0
    for (const name of ['VigilChecks', 'VigilCommits', 'VigilOpenWork']) {
      answers.set(name, async () => {
        waiting += 1
        mostAtOnce = Math.max(mostAtOnce, waiting)
        await new Promise((resolve) => setTimeout(resolve, 1))
        waiting -= 1
        return { data: { nodes: [] } }
      })
    }

    // Act
    await readVigilFacts(
      'fake-token',
      Array.from({ length: 250 }, (_, index) => ({
        id: index,
        nodeId: `R_${index}`,
      })),
      NOW,
    )

    // Assert
    expect(sent).toHaveLength(30)
    expect(mostAtOnce).toBeLessThanOrEqual(27)
    expect(Math.max(...sent.map(({ variables }) => variables.ids.length))).toBe(
      25,
    )
    expect(
      sent.find(({ name }) => name === 'VigilCommits')?.variables.since,
    ).toBe('2026-09-30T12:00:00.000Z')
  })
})
