/**
 * Unit Tests: CI and the last human commit of repositories
 *
 * GitHub's words become the ones of the pages, a bot is told from a person,
 * and a part GitHub did not answer is never read as "No CI" or as a missing
 * commit.
 *
 * @see src/lib/github/default-branches.ts
 */

import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { readDefaultBranches } from '@/lib/github/default-branches'

const { post, warn } = vi.hoisted(() => ({
  post: vi.fn<
    (
      path: string,
      body: { query: string; variables: { ids: string[] } },
    ) => Promise<{ data: unknown }>
  >(),
  warn: vi.fn(),
}))
vi.mock('@/lib/axios-github', () => ({
  createGitHubAxios: () => ({ post }),
}))
vi.mock('@/lib/logger', () => ({ createModuleLogger: () => ({ warn }) }))

interface Author {
  name: string | null
  email: string | null
  user: { login: string } | null
}

const RYOTA: Author = {
  name: 'Ryota Murakami',
  email: 'ryota@example.com',
  user: { login: 'ryota-murakami' },
}
const DEPENDABOT: Author = {
  name: 'dependabot[bot]',
  email: '49699333+dependabot[bot]@users.noreply.github.com',
  user: { login: 'dependabot[bot]' },
}

/** One repository as GitHub answers it, the newest commit first. */
function toNode(
  databaseId: number,
  {
    state = 'SUCCESS',
    commits = [[RYOTA, '2026-12-27T09:00:00Z']],
  }: { state?: string | null; commits?: [Author | null, string][] } = {},
): object {
  return {
    databaseId,
    defaultBranchRef: {
      target: {
        statusCheckRollup: state === null ? null : { state },
        history: {
          nodes: commits.map(([author, committedDate]) => ({
            committedDate,
            author,
          })),
        },
      },
    },
  }
}

/** Lets GitHub answer the next request with these repositories. */
function answerWith(nodes: unknown[], errors?: object[]): void {
  post.mockResolvedValueOnce({ data: { data: { nodes }, errors } })
}

describe('readDefaultBranches', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test.each([
    ['FAILURE', 'failing'],
    ['ERROR', 'failing'],
    ['PENDING', 'pending'],
    ['EXPECTED', 'pending'],
    ['SUCCESS', 'passing'],
    [null, 'none'],
    ['A_STATE_OF_TOMORROW', 'unavailable'],
  ])('the state %s of the checks is CI "%s"', async (state, ci) => {
    // Arrange
    answerWith([toNode(7, { state })])

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7'])

    // Assert
    expect(facts[7]?.ci).toBe(ci)
  })

  test('the last human commit is the first one a person wrote, behind those of bots', async () => {
    // Arrange
    answerWith([
      toNode(7, {
        commits: [
          [DEPENDABOT, '2026-12-27T09:00:00Z'],
          [DEPENDABOT, '2026-12-20T09:00:00Z'],
          [RYOTA, '2026-04-20T09:00:00Z'],
          [RYOTA, '2026-04-19T09:00:00Z'],
        ],
      }),
    ])

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7'])

    // Assert
    expect(facts[7]).toEqual({
      ci: 'passing',
      lastHumanCommit: { status: 'found', at: '2026-04-20T09:00:00Z' },
    })
  })

  test.each<[string, Author]>([
    ['an app', DEPENDABOT],
    [
      'an app without an account',
      { name: 'renovate[bot]', email: 'bot@renovateapp.com', user: null },
    ],
    [
      'an agent that signs with a name of its own',
      {
        name: 'Devin AI',
        email: '158243242+devin-ai-integration[bot]@users.noreply.github.com',
        user: null,
      },
    ],
    [
      'an agent GitHub knows by its login',
      {
        name: 'Vercel',
        email: 'team@example.com',
        user: { login: 'vercel[bot]' },
      },
    ],
    [
      'a workflow',
      {
        name: 'github-actions',
        email: 'github-actions@github.com',
        user: null,
      },
    ],
  ])('a commit of %s is not a human one', async (_who, author) => {
    // Arrange
    answerWith([toNode(7, { commits: [[author, '2026-12-27T09:00:00Z']] })])

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7'])

    // Assert
    expect(facts[7]).toMatchObject({
      lastHumanCommit: { status: 'not-found' },
    })
  })

  test.each<[string, Author]>([
    [
      'without a GitHub account',
      { name: 'Robotto', email: 'robot@example.com', user: null },
    ],
    [
      'whose name begins like a bot',
      {
        name: '[bot] fan',
        email: '1+bot-fan@users.noreply.github.com',
        user: { login: 'bot-fan' },
      },
    ],
  ])('a person %s is a person', async (_who, author) => {
    // Arrange
    answerWith([toNode(7, { commits: [[author, '2026-12-27T09:00:00Z']] })])

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7'])

    // Assert
    expect(facts[7]?.lastHumanCommit).toEqual({
      status: 'found',
      at: '2026-12-27T09:00:00Z',
    })
  })

  test('a repository without a commit has no CI, and that is an answer', async () => {
    // Arrange
    answerWith([{ databaseId: 7, defaultBranchRef: null }])

    // Assert
    await expect(readDefaultBranches('fake-token', ['R_7'])).resolves.toEqual({
      7: { ci: 'none', lastHumanCommit: { status: 'no-commits' } },
    })
  })

  test('checks this token may not read are "unavailable", not "none", and its neighbor keeps its own', async () => {
    // Arrange
    answerWith(
      [toNode(7, { state: null }), toNode(8, { state: null })],
      [
        {
          type: 'FORBIDDEN',
          path: ['nodes', 0, 'defaultBranchRef', 'target', 'statusCheckRollup'],
          message: 'Resource not accessible by integration',
        },
      ],
    )

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7', 'R_8'])

    // Assert
    expect(facts).toEqual({
      7: {
        ci: 'unavailable',
        lastHumanCommit: { status: 'found', at: '2026-12-27T09:00:00Z' },
      },
      8: {
        ci: 'none',
        lastHumanCommit: { status: 'found', at: '2026-12-27T09:00:00Z' },
      },
    })
  })

  test('failing CI is kept when GitHub refuses the account of an author', async () => {
    // Arrange
    answerWith(
      [
        toNode(7, {
          state: 'FAILURE',
          commits: [[{ ...RYOTA, user: null }, '2026-12-27T09:00:00Z']],
        }),
      ],
      [
        {
          path: [
            'nodes',
            0,
            'defaultBranchRef',
            'target',
            'history',
            'nodes',
            0,
            'author',
            'user',
          ],
          message: 'Resource protected by organization SAML enforcement',
        },
      ],
    )

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7'])

    // Assert
    expect(facts[7]).toEqual({
      ci: 'failing',
      lastHumanCommit: { status: 'found', at: '2026-12-27T09:00:00Z' },
    })
  })

  test.each([
    ['at the branch', ['nodes', 0, 'defaultBranchRef']],
    ['without a place', undefined],
  ])(
    'a branch GitHub could not read is missing, not empty (an error %s)',
    async (_where, path) => {
      // Arrange
      answerWith(
        [{ databaseId: 7, defaultBranchRef: null }],
        [{ path, message: 'Something went wrong' }],
      )

      // Assert
      await expect(readDefaultBranches('fake-token', ['R_7'])).resolves.toEqual(
        {},
      )
    },
  )

  test('a repository whose commits did not come takes no other with it', async () => {
    // Arrange: the history cannot be null, so GitHub empties what holds it
    answerWith(
      [{ databaseId: 7, defaultBranchRef: { target: null } }, null, toNode(9)],
      [{ path: ['nodes', 0, 'defaultBranchRef', 'target', 'history'] }],
    )

    // Act
    const facts = await readDefaultBranches('fake-token', ['R_7', 'R_8', 'R_9'])

    // Assert
    expect(Object.keys(facts)).toEqual(['9'])
  })

  test('asks for 15 repositories at a time, and a batch that fails leaves out its own only, without the token in the log', async () => {
    // Arrange
    const nodeIds = Array.from({ length: 20 }, (_, index) => `R_${index + 1}`)
    const headers = new AxiosHeaders({ Authorization: 'Bearer fake-token' })
    post.mockRejectedValueOnce(
      new AxiosError('Bad gateway', 'ERR_BAD_RESPONSE', { headers }, null, {
        status: 502,
        statusText: 'Bad Gateway',
        data: null,
        headers: {},
        config: { headers },
      }),
    )
    answerWith([16, 17, 18, 19, 20].map((id) => toNode(id)))

    // Act
    const facts = await readDefaultBranches('fake-token', nodeIds)

    // Assert
    expect(
      post.mock.calls.map(([, { variables }]) => variables.ids.length),
    ).toEqual([15, 5])
    expect(Object.keys(facts)).toEqual(['16', '17', '18', '19', '20'])
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { subject: 'default branches', status: 502, repositories: 15 },
      'GitHub did not answer for a batch of repositories',
    )
  })

  test.each<[string, (Author | null | 'unreadable')[], object]>([
    [
      'a newer commit is unreadable',
      ['unreadable', RYOTA],
      { status: 'unavailable' },
    ],
    [
      'a newer commit has no author',
      [DEPENDABOT, null, RYOTA],
      { status: 'unavailable' },
    ],
    [
      'an older commit is unreadable',
      [RYOTA, 'unreadable'],
      { status: 'found', at: '2026-12-27T09:00:00Z' },
    ],
  ])(
    'failing CI is kept, and no older commit is called the last human one, when %s',
    async (_what, authors, lastHumanCommit) => {
      // Arrange
      answerWith([
        {
          databaseId: 7,
          defaultBranchRef: {
            target: {
              statusCheckRollup: { state: 'FAILURE' },
              history: {
                nodes: authors.map((author) =>
                  author === 'unreadable'
                    ? null
                    : { committedDate: '2026-12-27T09:00:00Z', author },
                ),
              },
            },
          },
        },
      ])

      // Act
      const facts = await readDefaultBranches('fake-token', ['R_7'])

      // Assert
      expect(facts[7]).toEqual({ ci: 'failing', lastHumanCommit })
    },
  )

  test('asks for the checks, and for the authors of ten commits, the number the pages name', async () => {
    // Arrange
    answerWith([toNode(7)])

    // Act
    await readDefaultBranches('fake-token', ['R_7'])

    // Assert: the mock GitHub of the E2E tests answers these unasked
    const query = post.mock.calls[0]?.[1].query.replace(/\s+/g, ' ')
    expect(query).toContain('statusCheckRollup { state }')
    expect(query).toContain(
      'history(first: 10) { nodes { committedDate author { name email user { login } } } }',
    )
  })
})
