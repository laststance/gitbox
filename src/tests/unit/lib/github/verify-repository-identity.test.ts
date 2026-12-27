/**
 * A repository id is stored only after GitHub has confirmed it.
 *
 * @see src/lib/github/verify-repository-identity.ts
 */

import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createGitHubAxios, getGitHubToken } from '@/lib/axios-github'
import {
  backfillVerifiedRepositoryIds,
  verifyRepositoryIdentity,
} from '@/lib/github/verify-repository-identity'

vi.mock('@/lib/axios-github', () => ({
  getGitHubToken: vi.fn(),
  createGitHubAxios: vi.fn(),
}))

describe('verifyRepositoryIdentity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('returns the id GitHub answered with, including after a rename', async () => {
    // Arrange
    const get = vi.fn().mockResolvedValue({
      data: { id: 42, name: 'gitbox-renamed', owner: { login: 'laststance' } },
    })
    vi.mocked(getGitHubToken).mockResolvedValue('gho_token')
    vi.mocked(createGitHubAxios).mockReturnValue({ get } as never)

    // Act
    const verified = await verifyRepositoryIdentity('laststance', 'gitbox')

    // Assert
    expect(get).toHaveBeenCalledWith('/repos/laststance/gitbox')
    expect(verified).toEqual({
      outcome: 'confirmed',
      repository: {
        id: 42,
        owner: 'laststance',
        name: 'gitbox-renamed',
      },
    })
  })

  test('says the repository is gone only when GitHub answers 404', async () => {
    // Arrange
    vi.mocked(getGitHubToken).mockResolvedValue('gho_token')
    vi.mocked(createGitHubAxios).mockReturnValue({
      get: vi.fn().mockRejectedValue(
        new AxiosError('Not Found', '404', undefined, undefined, {
          status: 404,
          statusText: 'Not Found',
          headers: {},
          config: {} as never,
          data: {},
        }),
      ),
    } as never)

    // Act
    const verified = await verifyRepositoryIdentity('laststance', 'gitbox')

    // Assert
    expect(verified).toEqual({ outcome: 'gone' })
  })

  test('returns nothing when GitHub cannot be asked', async () => {
    // Arrange
    vi.mocked(getGitHubToken).mockResolvedValue(null)

    // Act
    const verified = await verifyRepositoryIdentity('laststance', 'gitbox')

    // Assert
    expect(verified).toEqual({ outcome: 'unavailable' })
    expect(createGitHubAxios).not.toHaveBeenCalled()
  })
})

describe('backfillVerifiedRepositoryIds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-16T00:00:00.000Z'))
    vi.mocked(getGitHubToken).mockResolvedValue('gho_token')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** A card from before the ids, added on 2026-02-01. */
  const card = {
    id: 'card-1',
    repo_owner: 'laststance',
    repo_name: 'gitbox',
    created_at: '2026-02-01T00:00:00.000Z',
  }

  /**
   * A Supabase client that lists `cards` and answers the updates of a card in
   * order. An update past the last answer succeeds.
   */
  function supabaseWith(
    cards: (typeof card)[],
    updateErrors: ({ code: string; message: string } | null)[] = [],
  ) {
    const updates: unknown[] = []
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      or: () => query,
      order: () => query,
      limit: async () => Promise.resolve({ data: cards, error: null }),
    }
    const from = vi.fn(() => ({
      ...query,
      update: (fields: unknown) => {
        const error = updateErrors[updates.length] ?? null
        updates.push(fields)
        return { eq: () => ({ is: async () => Promise.resolve({ error }) }) }
      },
    }))
    return { client: { from } as never, updates }
  }

  /** GitHub answers every question with this repository, or with this status. */
  function answerWith(answer: object | number) {
    const get =
      typeof answer === 'number'
        ? vi.fn().mockRejectedValue(
            new AxiosError('refused', String(answer), undefined, undefined, {
              status: answer,
              statusText: 'refused',
              headers: {},
              config: {} as never,
              data: {},
            }),
          )
        : vi.fn().mockResolvedValue({ data: answer })
    vi.mocked(createGitHubAxios).mockReturnValue({ get } as never)
    return get
  }

  test('confirms a card whose repository kept its name and is older than the card', async () => {
    // Arrange
    const { client, updates } = supabaseWith([card])
    answerWith({
      id: 42,
      name: 'gitbox',
      owner: { login: 'laststance' },
      created_at: '2026-01-31T00:00:00Z',
    })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toEqual([
      {
        github_repo_id: 42,
        github_identity_checked_at: '2026-10-16T00:00:00.000Z',
        repo_owner: 'laststance',
        repo_name: 'gitbox',
      },
    ])
  })

  test('does not confirm a card with a repository that is younger than the card, because it took the name later', async () => {
    // Arrange
    const { client, updates } = supabaseWith([card])
    answerWith({
      id: 42,
      name: 'gitbox',
      owner: { login: 'laststance' },
      created_at: '2026-02-02T00:00:00Z',
    })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toEqual([
      { github_identity_checked_at: '2026-10-16T00:00:00.000Z' },
    ])
  })

  test('does not confirm a card when GitHub does not say how old the repository is', async () => {
    // Arrange
    const { client, updates } = supabaseWith([card])
    answerWith({ id: 42, name: 'gitbox', owner: { login: 'laststance' } })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toEqual([
      { github_identity_checked_at: '2026-10-16T00:00:00.000Z' },
    ])
  })

  test('gives the card of a renamed repository its id and its new name', async () => {
    // Arrange: GitHub redirects the old name to the new one
    const { client, updates } = supabaseWith([card])
    answerWith({
      id: 42,
      name: 'gitbox-renamed',
      owner: { login: 'ryota-murakami' },
    })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toEqual([
      {
        github_repo_id: 42,
        github_identity_checked_at: '2026-10-16T00:00:00.000Z',
        repo_owner: 'ryota-murakami',
        repo_name: 'gitbox-renamed',
      },
    ])
  })

  test('stores the id alone when the new name is taken by another card or memory', async () => {
    // Arrange
    const { client, updates } = supabaseWith(
      [card],
      [{ code: '23505', message: 'duplicate key' }, null],
    )
    answerWith({
      id: 42,
      name: 'gitbox-renamed',
      owner: { login: 'laststance' },
    })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toHaveLength(2)
    expect(updates[1]).toEqual({
      github_repo_id: 42,
      github_identity_checked_at: '2026-10-16T00:00:00.000Z',
    })
  })

  test('remembers a card whose id is already on another card, so it does not fill the next batch', async () => {
    // Arrange
    const { client, updates } = supabaseWith(
      [card],
      [
        { code: '23505', message: 'duplicate key' },
        { code: '23505', message: 'duplicate key' },
        null,
      ],
    )
    answerWith({
      id: 42,
      name: 'gitbox-renamed',
      owner: { login: 'laststance' },
    })

    // Act
    await backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    expect(updates).toHaveLength(3)
    expect(updates[2]).toEqual({
      github_identity_checked_at: '2026-10-16T00:00:00.000Z',
    })
  })

  test('stops and reports when the database fails for another reason', async () => {
    // Arrange
    const { client, updates } = supabaseWith(
      [card],
      [{ code: '42501', message: 'permission denied' }],
    )
    answerWith({
      id: 42,
      name: 'gitbox-renamed',
      owner: { login: 'laststance' },
    })

    // Act
    const backfill = backfillVerifiedRepositoryIds(client, 'user-1')

    // Assert
    await expect(backfill).rejects.toThrow(
      'Failed to store the confirmed GitHub id',
    )
    expect(updates).toHaveLength(1)
  })

  // A token that cannot see the repository gets a 404 too
  test.each([404, 429])(
    'leaves a card unchecked when GitHub answers %i, so the next opening asks again',
    async (status) => {
      // Arrange
      const { client, updates } = supabaseWith([card])
      answerWith(status)

      // Act
      await backfillVerifiedRepositoryIds(client, 'user-1')

      // Assert
      expect(updates).toEqual([])
    },
  )

  // Value: protects=an MCP add cannot spend its whole request budget on the
  //   backfill — once the budget is out no new GitHub fetch is dispatched;
  //   fails_when=the workers keep fetching past the deadline and the route
  //   hits maxDuration; why_new=the budget is new; seam=none
  test('stops dispatching GitHub fetches once the backfill budget runs out', async () => {
    // Arrange: six cards — one more than the five in-flight slots — and the
    // clock moves past the deadline while the first fetches are out
    const { client, updates } = supabaseWith(
      [1, 2, 3, 4, 5, 6].map((n) => ({
        ...card,
        id: `card-${n}`,
        repo_name: `repo-${n}`,
      })),
    )
    const get = vi.fn().mockImplementation(async () => {
      vi.setSystemTime(new Date('2026-10-16T00:01:00.000Z'))
      return {
        data: { id: 42, name: 'renamed', owner: { login: 'laststance' } },
      }
    })
    vi.mocked(createGitHubAxios).mockReturnValue({ get } as never)

    // Act — the deadline is 1s after the fixed start time
    await backfillVerifiedRepositoryIds(client, 'user-1', undefined, 1000)

    // Assert: only the first five went out; the sixth was left unchecked
    expect(get).toHaveBeenCalledTimes(5)
    expect(updates).toHaveLength(5)
  })
})
