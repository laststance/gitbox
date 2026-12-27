/**
 * Unit Tests: the counts of open issues and pull requests
 *
 * GitHub is asked in batches. One that fails leaves its repositories out and
 * takes no other with it, and the token never reaches a log.
 *
 * @see src/lib/github/open-work-counts.ts
 */

import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { readOpenWorkCounts } from '@/lib/github/open-work-counts'

const { post, warn } = vi.hoisted(() => ({
  post: vi.fn<
    (
      path: string,
      body: { variables: { ids: string[] } },
    ) => Promise<{ data: unknown }>
  >(),
  warn: vi.fn(),
}))
vi.mock('@/lib/axios-github', () => ({
  createGitHubAxios: () => ({ post }),
}))
vi.mock('@/lib/logger', () => ({ createModuleLogger: () => ({ warn }) }))

/** `R_7` is the repository with the numeric id 7. */
const toNode = (nodeId: string): object => ({
  databaseId: Number(nodeId.slice(2)),
  pushedAt: '2026-12-27T09:00:00Z',
  issues: { totalCount: 2 },
  pullRequests: { totalCount: 1 },
})

describe('readOpenWorkCounts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    post.mockImplementation(async (_path, { variables }) => ({
      data: { data: { nodes: variables.ids.map(toNode) } },
    }))
  })

  test('answers issues, pull requests and the last push by the id of the repository', async () => {
    // Act
    const counts = await readOpenWorkCounts('fake-token', ['R_7'])

    // Assert
    expect(counts).toEqual({
      7: { issues: 2, pullRequests: 1, pushedAt: '2026-12-27T09:00:00Z' },
    })
  })

  test('asks for 25 repositories at a time', async () => {
    // Arrange
    const nodeIds = Array.from({ length: 60 }, (_, index) => `R_${index + 1}`)

    // Act
    const counts = await readOpenWorkCounts('fake-token', nodeIds)

    // Assert
    expect(
      post.mock.calls.map(([, { variables }]) => variables.ids.length),
    ).toEqual([25, 25, 10])
    expect(Object.keys(counts)).toHaveLength(60)
  })

  test('a batch that fails leaves out its repositories only, and the token is not logged', async () => {
    // Arrange
    const nodeIds = Array.from({ length: 30 }, (_, index) => `R_${index + 1}`)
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

    // Act
    const counts = await readOpenWorkCounts('fake-token', nodeIds)

    // Assert
    expect(Object.keys(counts)).toEqual(['26', '27', '28', '29', '30'])
    expect(warn).toHaveBeenCalledWith(
      { subject: 'open work', status: 502, repositories: 25 },
      'GitHub did not answer for a batch of repositories',
    )
  })

  test('a repository GitHub does not count is missing, not 0', async () => {
    // Arrange
    post.mockResolvedValueOnce({
      data: {
        data: { nodes: [null, toNode('R_2')] },
        errors: [{ message: 'Resource protected by organization SAML' }],
      },
    })

    // Act
    const counts = await readOpenWorkCounts('fake-token', ['R_1', 'R_2'])

    // Assert
    expect(Object.keys(counts)).toEqual(['2'])
  })

  test('an answer without data leaves its repositories out', async () => {
    // Arrange
    post.mockResolvedValueOnce({
      data: { errors: [{ message: 'Something went wrong' }] },
    })

    // Assert
    await expect(readOpenWorkCounts('fake-token', ['R_1'])).resolves.toEqual({})
  })

  test('an account without a repository sends no request', async () => {
    await expect(readOpenWorkCounts('fake-token', [])).resolves.toEqual({})
    expect(post).not.toHaveBeenCalled()
  })
})
