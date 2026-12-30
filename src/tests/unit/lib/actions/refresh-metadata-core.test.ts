/**
 * Unit tests: refreshing a card writes GitHub's snapshot and keeps the name.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, test, vi } from 'vitest'

import {
  CARDS_PER_METADATA_REFRESH,
  cardsForThisRefresh,
  refreshBoardMetadataCore,
  refreshCardMetadataCore,
  type ReadRepositorySnapshot,
} from '@/lib/actions/refresh-metadata-core'
import { ActionUserError } from '@/lib/actions/types'
import type { Database } from '@/lib/supabase/types'
import type { GitHubRepository } from '@/lib/types/github'

const USER_ID = '00000000-0000-0000-0000-000000000001'

const repository: GitHubRepository = {
  id: 42,
  name: 'gitbox',
  full_name: 'laststance/gitbox',
  owner: { login: 'laststance', avatar_url: '' },
  description: 'Boards for repositories',
  stargazers_count: 7,
  language: 'TypeScript',
  topics: ['kanban'],
  visibility: 'public',
  updated_at: '2026-10-16T00:00:00Z',
}

/** The card of {@link repository}. */
const CARD_ROW = {
  id: 'card-1',
  repo_owner: 'laststance',
  repo_name: 'gitbox',
  github_repo_id: 42,
}

function readAs(
  result: Awaited<ReturnType<ReadRepositorySnapshot>>,
): ReadRepositorySnapshot {
  return async () => result
}

function fakeSupabase(options: {
  board?: { id: string } | null
  card?: {
    id: string
    repo_owner: string
    repo_name: string
    github_repo_id: number | null
  } | null
  cards?: Array<{
    id: string
    repo_owner: string
    repo_name: string
    github_repo_id: number | null
  }>
}) {
  const updates: Array<Record<string, unknown>> = []
  const client = {
    updates,
    from(table: string) {
      const builder = {
        select() {
          return builder
        },
        eq() {
          return builder
        },
        order() {
          return builder
        },
        async range() {
          return Promise.resolve({ data: options.cards ?? [], error: null })
        },
        async maybeSingle() {
          if (table === 'board') {
            return Promise.resolve({
              data:
                options.board === undefined ? { id: 'board-1' } : options.board,
              error: null,
            })
          }
          return Promise.resolve({ data: options.card ?? null, error: null })
        },
        update(payload: Record<string, unknown>) {
          return {
            async eq() {
              updates.push(payload)
              return Promise.resolve({ error: null })
            },
          }
        },
      }
      return builder
    },
  }
  return client
}

describe('refreshCardMetadataCore', () => {
  test('stores the snapshot and does not decide which repository a card without a GitHub id is', async () => {
    // Arrange
    const supabase = fakeSupabase({
      card: {
        id: 'card-1',
        repo_owner: 'laststance',
        repo_name: 'gitbox',
        github_repo_id: null,
      },
    })

    // Act
    const refreshed = await refreshCardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'card-1',
      readAs({ outcome: 'read', repository }),
    )

    // Assert
    expect(refreshed).toEqual({
      id: 'card-1',
      description: 'Boards for repositories',
      meta: {
        stars: 7,
        language: 'TypeScript',
        topics: ['kanban'],
        visibility: 'public',
        description: 'Boards for repositories',
        updatedAt: '2026-10-16T00:00:00Z',
        githubId: 42,
      },
    })
    expect(supabase.updates).toEqual([{ meta: refreshed.meta }])
  })

  test.each([
    ['https://pandabrew.laststance.io', 'https://pandabrew.laststance.io/'],
    [' https://a.test/docs ', 'https://a.test/docs'],
  ])(
    'stores the website given on GitHub: %s',
    async (homepage, storedHomepage) => {
      // Arrange
      const supabase = fakeSupabase({ card: CARD_ROW })

      // Act
      const refreshed = await refreshCardMetadataCore(
        supabase as unknown as SupabaseClient<Database>,
        USER_ID,
        'card-1',
        readAs({ outcome: 'read', repository: { ...repository, homepage } }),
      )

      // Assert
      expect(refreshed.meta.homepage).toBe(storedHomepage)
    },
  )

  // A key that is left out takes the website of the refresh before off the card
  test.each([
    ['none', null],
    ['an empty text', ''],
    ['no scheme', 'example.com'],
    ['a script', 'javascript:alert(1)'],
    ['a password', 'https://me@a.test'],
    ['more than the card has room for', `https://a.test/${'x'.repeat(2048)}`],
  ])(
    'leaves the website off when GitHub has %s',
    async (_description, homepage) => {
      // Arrange
      const supabase = fakeSupabase({ card: CARD_ROW })

      // Act
      const refreshed = await refreshCardMetadataCore(
        supabase as unknown as SupabaseClient<Database>,
        USER_ID,
        'card-1',
        readAs({ outcome: 'read', repository: { ...repository, homepage } }),
      )

      // Assert
      expect(refreshed.meta).not.toHaveProperty('homepage')
    },
  )

  test('keeps the card name when GitHub has renamed the repository', async () => {
    // Arrange
    const supabase = fakeSupabase({
      card: {
        id: 'card-1',
        repo_owner: 'laststance',
        repo_name: 'gitbox',
        github_repo_id: 42,
      },
    })
    const renamed: GitHubRepository = {
      ...repository,
      name: 'gitbox-next',
      full_name: 'ryota-murakami/gitbox-next',
      owner: { login: 'ryota-murakami', avatar_url: '' },
    }

    // Act
    await refreshCardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'card-1',
      readAs({ outcome: 'read', repository: renamed }),
    )

    // Assert
    expect(supabase.updates).toEqual([
      {
        meta: {
          stars: 7,
          language: 'TypeScript',
          topics: ['kanban'],
          visibility: 'public',
          description: 'Boards for repositories',
          updatedAt: '2026-10-16T00:00:00Z',
          githubId: 42,
        },
      },
    ])
  })

  // Value: protects=a name that now belongs to a different repository does not replace this card's snapshot; fails_when=the card takes the other repository's stars and id; why_new=the stored id is how a reused name is told apart; seam=none; no_claim=the toast text beyond the sentence
  test('leaves a card whose name now belongs to a different repository', async () => {
    // Arrange
    const supabase = fakeSupabase({
      card: {
        id: 'card-1',
        repo_owner: 'laststance',
        repo_name: 'gitbox',
        github_repo_id: 42,
      },
    })

    // Act
    const refresh = refreshCardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'card-1',
      readAs({ outcome: 'read', repository: { ...repository, id: 99 } }),
    )

    // Assert
    await expect(refresh).rejects.toThrow(ActionUserError)
    await expect(refresh).rejects.toThrow(
      'This name now belongs to a different repository, so the card was left as it is.',
    )
    expect(supabase.updates).toEqual([
      {
        github_identity_checked_at: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T/,
        ) as string,
      },
    ])
    expect(supabase.updates[0]).not.toHaveProperty('meta')
  })

  // Value: protects=a missing card is explained instead of being reported as an unexpected error; fails_when=the toast says an unexpected error occurred and the card looks broken; why_new=the refresh reads the card before GitHub; seam=none; no_claim=Sentry
  test("says the card was not found when it is not this user's", async () => {
    // Arrange
    const supabase = fakeSupabase({ card: null })

    // Act
    const refresh = refreshCardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'card-1',
      readAs({ outcome: 'read', repository }),
    )

    // Assert
    await expect(refresh).rejects.toThrow('Card not found')
    expect(supabase.updates).toEqual([])
  })
})

describe('refreshCardMetadataCore, when GitHub refuses the token of the user', () => {
  test('says that the sign-in has expired, with the code the board page reads, and marks nothing', async () => {
    // Arrange
    const supabase = fakeSupabase({ card: CARD_ROW })

    // Act
    const refresh = refreshCardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'card-1',
      readAs({ outcome: 'sign-in-needed' }),
    )

    // Assert
    await expect(refresh).rejects.toThrow(
      'Your GitHub sign-in has expired. Sign in again.',
    )
    await expect(refresh).rejects.toMatchObject({
      errorCode: 'GITHUB_SIGN_IN_NEEDED',
    })
    expect(supabase.updates).toEqual([])
  })
})

describe('refreshBoardMetadataCore, when GitHub refuses the token of the user', () => {
  /** Thirty cards of a board, `repo-1` to `repo-30`. */
  const THIRTY_CARDS = Array.from({ length: 30 }, (_, index) => ({
    id: `card-${index + 1}`,
    repo_owner: 'laststance',
    repo_name: `repo-${index + 1}`,
    github_repo_id: null,
  }))

  /** Answers after a turn of the event loop, as a request does. */
  async function afterATurn(): Promise<void> {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  }

  test('stops after the requests that are on their way, and marks no card', async () => {
    // Arrange
    const supabase = fakeSupabase({ cards: THIRTY_CARDS })
    const read = vi.fn<ReadRepositorySnapshot>(async () => {
      await afterATurn()
      return { outcome: 'sign-in-needed' }
    })

    // Act
    const result = await refreshBoardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'board-1',
      read,
    )

    // Assert: five go out together, the other 25 are not asked
    expect(read).toHaveBeenCalledTimes(5)
    expect(result.updated).toEqual([])
    expect(result.failed).toHaveLength(30)
    expect(new Set(result.failed.map(({ reason }) => reason))).toEqual(
      new Set(['sign-in-needed']),
    )
    expect(supabase.updates).toEqual([])
  })

  test('keeps the cards that were read before the token was refused', async () => {
    // Arrange: GitHub knows the token for the first three repositories only
    const supabase = fakeSupabase({ cards: THIRTY_CARDS })
    const read = vi.fn<ReadRepositorySnapshot>(async (_owner, name) => {
      await afterATurn()
      return ['repo-1', 'repo-2', 'repo-3'].includes(name)
        ? { outcome: 'read', repository }
        : { outcome: 'sign-in-needed' }
    })

    // Act
    const result = await refreshBoardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'board-1',
      read,
    )

    // Assert
    expect(result.updated.map(({ id }) => id).toSorted()).toEqual([
      'card-1',
      'card-2',
      'card-3',
    ])
    expect(result.failed).toHaveLength(27)
    expect(supabase.updates).toHaveLength(3)
    expect(read.mock.calls.length).toBeLessThanOrEqual(8)
  })
})

describe('refreshBoardMetadataCore', () => {
  // Value: protects=one missing repository does not stop the rest of the board from refreshing; fails_when=the first 404 rejects the whole request and every other card keeps its old snapshot; why_new=a board refresh asks GitHub once per card; seam=none; no_claim=the header toast
  test('refreshes the card GitHub still has and leaves the one it does not', async () => {
    // Arrange
    const supabase = fakeSupabase({
      cards: [
        {
          id: 'card-gone',
          repo_owner: 'laststance',
          repo_name: 'gone',
          github_repo_id: 1,
        },
        {
          id: 'card-live',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          github_repo_id: 42,
        },
      ],
    })
    const read: ReadRepositorySnapshot = vi.fn(async (_owner, name) => {
      if (name === 'gone') return { outcome: 'gone' as const }
      return { outcome: 'read' as const, repository }
    })

    // Act
    const result = await refreshBoardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'board-1',
      read,
    )

    // Assert
    expect(result.failed).toEqual([{ id: 'card-gone', reason: 'gone' }])
    expect(result.updated.map((card) => card.id)).toEqual(['card-live'])
    expect(result.remaining).toBe(0)
    expect(result.updated[0]?.meta.githubId).toBe(42)
  })

  // Value: protects=a board GitHub did not answer is not announced as empty; fails_when=the toast says there are no cards to refresh and the user thinks the board was updated; why_new=a skipped read used to be dropped from the result; seam=none; no_claim=the toast method
  test('reports every card GitHub did not answer', async () => {
    // Arrange
    const supabase = fakeSupabase({
      cards: [
        {
          id: 'card-1',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          github_repo_id: 42,
        },
      ],
    })

    // Act
    const result = await refreshBoardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'board-1',
      readAs({ outcome: 'unavailable' }),
    )

    // Assert
    expect(result).toEqual({
      updated: [],
      failed: [{ id: 'card-1', reason: 'unavailable' }],
      remaining: 0,
    })
    expect(supabase.updates).toEqual([
      {
        github_identity_checked_at: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T/,
        ) as string,
      },
    ])
    expect(supabase.updates[0]).not.toHaveProperty('meta')
  })

  // Value: protects=a board refresh does not ask GitHub about more than 100 cards at once; fails_when=one click requests every card and the request runs long enough to time out; why_new=the cap; seam=none; no_claim=the order of the next batch
  test('leaves cards past the first 100 for the next refresh', () => {
    // Arrange
    const cards = Array.from(
      { length: CARDS_PER_METADATA_REFRESH + 1 },
      (_, index) => index,
    )

    // Act
    const batch = cardsForThisRefresh(cards)

    // Assert
    expect(batch.batch).toHaveLength(100)
    expect(batch.batch[0]).toBe(0)
    expect(batch.batch[99]).toBe(99)
    expect(batch.remaining).toBe(1)
  })

  // Value: protects=refreshing a board the user does not own writes nothing; fails_when=another account's cards are read from GitHub and updated; why_new=the board id comes from the browser; seam=none; no_claim=row level security
  test("says the board was not found when it is not this user's", async () => {
    // Arrange
    const supabase = fakeSupabase({ board: null, cards: [] })
    const read = vi.fn<ReadRepositorySnapshot>()

    // Act
    const refresh = refreshBoardMetadataCore(
      supabase as unknown as SupabaseClient<Database>,
      USER_ID,
      'board-1',
      read,
    )

    // Assert
    await expect(refresh).rejects.toThrow('Board not found')
    expect(read).not.toHaveBeenCalled()
    expect(supabase.updates).toEqual([])
  })
})
