/**
 * Unit Tests: placing actions enforce "one repository, one card per user" (Issue #215)
 *
 * Runs `addRepositoriesToBoard` and `moveCardToBoard` against a stubbed
 * Supabase client to lock in the paths E2E cannot reach reliably:
 * - a failed placement lookup must abort before any write (fail closed)
 * - a malformed payload must be rejected before any query
 * - an insert rejected by the unique index must surface the race sentence
 * - a move the caller has no right to must stop before the database function
 *
 * The happy paths and the real database constraints are covered by E2E
 * (`e2e/logged-in/one-repo-across-boards.spec.ts`).
 *
 * @see src/lib/actions/repo-cards.ts
 */

import * as Sentry from '@sentry/nextjs'
import { describe, test, expect, vi, beforeEach } from 'vitest'

import type { GitHubRepository } from '@/lib/actions/github'
import {
  addRepositoriesToBoard,
  moveCardToBoard,
} from '@/lib/actions/repo-cards'
import { addRepositoriesToBoardCore } from '@/lib/actions/repo-cards-core'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'
import {
  backfillVerifiedRepositoryIds,
  lookupRepositoryByGitHubId,
  verifyRepositoryIdentities,
} from '@/lib/github/verify-repository-identity'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({
  createModuleLogger: () => ({ warn: vi.fn(), error: vi.fn() }),
}))

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(),
}))

/** The confirmation GitHub would return for one repository in these tests. */
const { confirmedRepository } = vi.hoisted(() => {
  function confirmedRepository(owner: string, name: string, id?: number) {
    return {
      outcome: 'confirmed' as const,
      repository: {
        // free-repo is the id the insert assertions already expect. Any other
        // name gets its own id, so two repositories are not one GitHub id.
        id:
          id ??
          (name.toLowerCase() === 'free-repo'
            ? 1001
            : 2000 + name.toLowerCase().charCodeAt(0)),
        owner,
        name,
        // The card's `meta` comes from this answer now, not from what the
        // caller claimed — the mock mirrors the same values `makeRepository`
        // sends so the stored snapshot stays the expected one.
        stargazers_count: 0,
        language: null,
        topics: [],
        description: null,
        visibility: 'public' as const,
        updated_at: '2026-01-01T00:00:00Z',
      },
    }
  }
  return { confirmedRepository }
})

vi.mock('@/lib/github/verify-repository-identity', () => ({
  verifyRepositoryIdentities: vi.fn(
    async (repositories: { owner: string; name: string }[]) =>
      repositories.map((repository) =>
        confirmedRepository(repository.owner, repository.name),
      ),
  ),
  lookupRepositoryByGitHubId: vi.fn(async (id: number) =>
    confirmedRepository('laststance', `moved-${id}`, id),
  ),
  backfillVerifiedRepositoryIds: vi.fn(async () => undefined),
}))

type QueryResult = {
  data: unknown
  error: { code?: string; message: string } | null
}

/**
 * Minimal stand-in for a PostgREST query builder: every filter returns the same
 * builder, and awaiting it (directly or via single / maybeSingle) yields `result`.
 * `answers.insert` is the spy to expose as the builder's `insert` method, when
 * the table under test is written to. `answers.single` / `answers.maybeSingle`
 * give those two calls their own answer when one table is read both as a list
 * and as a single row within the same action.
 */
function makeQuery(
  result: QueryResult,
  answers: {
    insert?: () => unknown
    single?: QueryResult
    maybeSingle?: QueryResult
  } = {},
) {
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    order: () => query,
    limit: () => query,
    single: async () => answers.single ?? result,
    maybeSingle: async () => answers.maybeSingle ?? result,
    insert: answers.insert,
    // The placement lookup pages with `.range()`; a short answer is one page.
    range: async () => result,
    update: (_payload?: unknown) => query,
    // Makes the builder awaitable, like the real PostgREST builder
    then: async (resolve: (value: QueryResult) => unknown) => resolve(result),
  }
  return query
}

/**
 * Sign in as `user-1` with a Supabase stub that answers per table.
 *
 * `repocard` answers the list read of the placement lookup. The optional
 * `repocardSingle` / `repocardMaybeSingle` entries answer the single-row reads
 * of the same table (the card being acted on, the highest order in a column).
 * `rpc` is the answer of the database function the action calls.
 */
function signInWithSupabaseStub(tables: {
  board?: QueryResult
  statuslist?: QueryResult
  repocard: QueryResult
  repocardSingle?: QueryResult
  repocardMaybeSingle?: QueryResult
  /** The answer of the database to a change of a card's name. */
  repocardUpdate?: QueryResult
  insert?: QueryResult
  rpc?: QueryResult
  /** What the user has chosen. Left out: a repository on one board only. */
  isAllowedOnSeveralBoards?: boolean
}) {
  const cardUpdate = vi.fn()
  const insert = vi.fn(() =>
    makeQuery(tables.insert ?? { data: [], error: null }),
  )
  const rpc = vi.fn(
    async () => tables.rpc ?? { data: 'new-card-id', error: null },
  )
  const from = vi.fn((table: string) => {
    if (table === 'board') {
      return makeQuery(
        tables.board ?? {
          data: { id: 'board-1', user_id: 'user-1' },
          error: null,
        },
      )
    }
    if (table === 'statuslist') {
      return makeQuery(
        tables.statuslist ?? { data: { id: 'status-1' }, error: null },
      )
    }
    if (table === 'repocard') {
      const query = makeQuery(tables.repocard, {
        insert,
        single: tables.repocardSingle,
        maybeSingle: tables.repocardMaybeSingle,
      })
      query.update = (payload?: unknown) => {
        cardUpdate(payload)
        return makeQuery(tables.repocardUpdate ?? { data: null, error: null })
      }
      return query
    }
    if (table === 'user_settings') {
      return makeQuery({
        data: {
          allow_repository_on_several_boards:
            tables.isAllowedOnSeveralBoards ?? false,
        },
        error: null,
      })
    }
    throw new Error(`Unexpected table read: ${table}`)
  })

  vi.mocked(getCachedClaims).mockResolvedValue({
    supabase: { from, rpc },
    claims: { sub: 'user-1' },
  } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)

  return { from, insert, rpc, cardUpdate }
}

/** A catalog repository as the picker sends it. */
function makeRepository(owner: string, name: string): GitHubRepository {
  return {
    id: 1001,
    name,
    full_name: `${owner}/${name}`,
    owner: { login: owner, avatar_url: '' },
    description: null,
    stargazers_count: 0,
    language: null,
    topics: [],
    visibility: 'public',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('addRepositoriesToBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(verifyRepositoryIdentities).mockImplementation(
      async (repositories) =>
        repositories.map((repository) =>
          confirmedRepository(repository.owner, repository.name),
        ),
    )
    vi.mocked(backfillVerifiedRepositoryIds).mockResolvedValue(undefined)
  })

  test('adds nothing when the lookup of existing cards fails', async () => {
    // Arrange
    const { insert } = signInWithSupabaseStub({
      repocard: { data: null, error: { message: 'connection reset' } },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'gitbox'),
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  test('reads the board while the rename backfill is still running, and reads the column order only after placements have come back', async () => {
    // Arrange — the board starts at once. The placement read waits for the
    // backfill, and the column order waits until that placement answer is
    // back, so two adds do not share a maximum taken before either inserts.
    // The backfill is the mock, not a query on the stub.
    const releases: Array<() => void> = []
    let releaseBackfill: (() => void) | undefined
    const backfillDone = new Promise<void>((resolve) => {
      releaseBackfill = (): void => {
        resolve()
      }
    })
    vi.mocked(backfillVerifiedRepositoryIds).mockReturnValue(backfillDone)
    async function answerWhenTheReadHasStarted<T>(value: T): Promise<T> {
      return new Promise((resolve) => {
        releases.push(() => resolve(value))
      })
    }
    const insert = vi.fn(() => ({
      select: async () => ({
        data: [
          {
            id: 'card-1',
            board_id: 'board-1',
            status_id: 'status-1',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            order: 3,
            meta: { stars: 0, visibility: 'public', githubId: 1001 },
            created_at: '2026-10-16T00:00:00Z',
            updated_at: '2026-10-16T00:00:00Z',
            projectinfo: null,
          },
        ],
        error: null,
      }),
    }))
    const repocard = {
      select: () => repocard,
      eq: () => repocard,
      order: () => repocard,
      limit: () => repocard,
      range: async () => answerWhenTheReadHasStarted({ data: [], error: null }),
      maybeSingle: async () =>
        answerWhenTheReadHasStarted({ data: { order: 2 }, error: null }),
      insert,
    }
    const from = vi.fn((table: string) => {
      if (table === 'board') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                single: async () =>
                  answerWhenTheReadHasStarted({
                    data: { id: 'board-1', user_id: 'user-1' },
                    error: null,
                  }),
              }),
            }),
          }),
        }
      }
      if (table === 'repocard') return repocard
      if (table === 'statuslist') {
        // The column-belongs-to-board check resolves at once — only the
        // reads the test paces (board, placements, column order) queue up.
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'status-1' },
                  error: null,
                }),
              }),
            }),
          }),
        }
      }
      if (table === 'user_settings') {
        return makeQuery({
          data: {
            allow_repository_on_several_boards: false,
          },
          error: null,
        })
      }
      throw new Error(`Unexpected table read: ${table}`)
    })
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase: { from, rpc: vi.fn() },
      claims: { sub: 'user-1' },
    } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)

    // Act
    const pending = addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])
    await vi.waitFor(() => {
      expect(releases).toHaveLength(1)
    })
    expect(insert).not.toHaveBeenCalled()

    releaseBackfill?.()
    await vi.waitFor(() => {
      expect(releases).toHaveLength(2)
    })
    expect(insert).not.toHaveBeenCalled()

    const startedBeforeOrder = releases.splice(0, 2)
    for (const release of startedBeforeOrder) release()
    await vi.waitFor(() => {
      expect(releases).toHaveLength(1)
    })
    for (const release of releases) release()
    const result = await pending

    // Assert
    expect(result.success).toBe(true)
    expect(insert).toHaveBeenCalledWith([
      {
        board_id: 'board-1',
        status_id: 'status-1',
        repo_owner: 'laststance',
        repo_name: 'free-repo',
        github_repo_id: 1001,
        order: 3,
        meta: {
          stars: 0,
          language: null,
          topics: [],
          visibility: 'public',
          description: null,
          updatedAt: '2026-01-01T00:00:00Z',
          githubId: 1001,
        },
      },
    ])
  })

  test('rejects a repository name carrying markup before running any query', async () => {
    // Arrange
    const { from } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', '<img src=x onerror=alert(1)>'),
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(from).not.toHaveBeenCalled()
  })

  test('refuses a description that is not text before running any query', async () => {
    // Arrange
    const { from } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      {
        ...makeRepository('laststance', 'gitbox'),
        description: { text: 'not a string' } as unknown as null,
      },
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(from).not.toHaveBeenCalled()
  })

  // Value: protects=an oversized selection is refused with a sentence the user
  //   can act on, before any query runs;
  //   fails_when=the size check is removed or thrown as a plain Error, so the
  //   picker shows "An unexpected error occurred" and Sentry records a bug;
  //   why_new=repo-card.test.ts checks the schema limit only, not what the
  //   action tells the user; seam=none
  test('tells the user the limit when more than 100 repositories are added at once', async () => {
    // Arrange
    const { from } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })
    const oversizedSelection = Array.from({ length: 101 }, (_, index) => ({
      ...makeRepository('laststance', `repo-${index}`),
      id: index + 1,
    }))

    // Act
    const result = await addRepositoriesToBoard(
      'board-1',
      'status-1',
      oversizedSelection,
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Add at most 100 repositories at once',
    })
    expect(from).not.toHaveBeenCalled()
  })

  test('reports where each repository lives instead of failing when all of them are already placed', async () => {
    // Arrange
    const { insert } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            repo_owner: 'laststance',
            repo_name: 'gitbox',
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
          {
            repo_owner: 'laststance',
            repo_name: 'old-project',
            board: { id: 'board-3', user_id: 'user-1', name: 'Side Projects' },
          },
        ],
        error: null,
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('Laststance', 'GitBox'),
      makeRepository('laststance', 'old-project'),
    ])

    // Assert
    expect(result).toEqual({
      success: true,
      data: {
        addedCount: 0,
        cards: [],
        skipped: [
          {
            fullName: 'Laststance/GitBox',
            reason: 'other-board',
            message: 'Laststance/GitBox is already on board "Work Projects"',
            boardId: 'board-2',
            boardName: 'Work Projects',
          },
          {
            fullName: 'laststance/old-project',
            reason: 'other-board',
            message:
              'laststance/old-project is already on board "Side Projects"',
            boardId: 'board-3',
            boardName: 'Side Projects',
          },
        ],
      },
    })
    expect(insert).not.toHaveBeenCalled()
  })

  test('puts the website GitHub answers with on the new card, not the one the browser names, and brings back the Website link the repository kept', async () => {
    // Arrange
    const { insert } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
      insert: {
        data: [
          {
            id: 'card-9',
            board_id: 'board-1',
            status_id: 'status-1',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            order: 0,
            meta: { homepage: 'https://free-repo.test/' },
            created_at: '2026-10-11T00:00:00Z',
            updated_at: '2026-10-11T00:00:00Z',
            projectinfo: {
              comment: null,
              comment_color: null,
              show_comment: null,
              links: [{ type: 'website', url: 'https://kept.test' }],
              v1_definition: null,
            },
          },
        ],
        error: null,
      },
    })
    const answer = confirmedRepository('laststance', 'free-repo')
    vi.mocked(verifyRepositoryIdentities).mockResolvedValueOnce([
      {
        ...answer,
        repository: {
          ...answer.repository,
          homepage: 'https://free-repo.test',
        },
      },
    ])

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      {
        ...makeRepository('laststance', 'free-repo'),
        homepage: 'https://browser-says.test',
      },
    ])

    // Assert
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        meta: expect.objectContaining({ homepage: 'https://free-repo.test/' }),
      }),
    ])
    expect(result).toMatchObject({
      success: true,
      data: { cards: [{ websiteLinks: ['https://kept.test/'] }] },
    })
  })

  // Value: protects=a mixed selection adds the free repository below the
  //   cards already in the column, remembers its GitHub id, and reports the
  //   held one;
  //   fails_when=the insert also carries the skipped repository, the new card
  //   restarts at order 0, or meta.githubId is dropped;
  //   why_new=the other tests of this action stop before the insert or make it
  //   fail, so nothing checks what is written;
  //   seam=none
  test('adds only the free repository of a mixed selection, below the cards already in the column, and reports the held one', async () => {
    // Arrange
    const { insert } = signInWithSupabaseStub({
      // Another board of the user holds laststance/gitbox
      repocard: {
        data: [
          {
            repo_owner: 'laststance',
            repo_name: 'gitbox',
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
      // Highest order in the target column
      repocardMaybeSingle: { data: { order: 4 }, error: null },
      insert: {
        data: [
          {
            id: 'card-9',
            board_id: 'board-1',
            status_id: 'status-1',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            order: 5,
            meta: { stars: 0, visibility: 'public', githubId: 1001 },
            created_at: '2026-10-11T00:00:00Z',
            updated_at: '2026-10-11T00:00:00Z',
            // Nothing saved for this repository
            projectinfo: null,
          },
        ],
        error: null,
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
      makeRepository('laststance', 'gitbox'),
    ])

    // Assert
    expect(insert).toHaveBeenCalledTimes(1)
    expect(insert).toHaveBeenCalledWith([
      {
        board_id: 'board-1',
        status_id: 'status-1',
        repo_owner: 'laststance',
        repo_name: 'free-repo',
        github_repo_id: 1001,
        order: 5,
        meta: {
          stars: 0,
          language: null,
          topics: [],
          visibility: 'public',
          description: null,
          updatedAt: '2026-01-01T00:00:00Z',
          githubId: 1001,
        },
      },
    ])
    expect(result).toEqual({
      success: true,
      data: {
        addedCount: 1,
        cards: [
          {
            id: 'card-9',
            boardId: 'board-1',
            statusId: 'status-1',
            repoOwner: 'laststance',
            repoName: 'free-repo',
            order: 5,
            meta: { stars: 0, visibility: 'public', githubId: 1001 },
            createdAt: '2026-10-11T00:00:00Z',
            updatedAt: '2026-10-11T00:00:00Z',
            comment: { comment: '', color: 'primary', showComment: null },
            v1Plan: null,
            websiteLinks: [],
          },
        ],
        skipped: [
          {
            fullName: 'laststance/gitbox',
            reason: 'other-board',
            message: 'laststance/gitbox is already on board "Work Projects"',
            boardId: 'board-2',
            boardName: 'Work Projects',
          },
        ],
      },
    })
  })

  test('stores the id GitHub confirmed, not the id the browser sent', async () => {
    // Arrange: GitHub answers display fields that differ from the request
    // fixture (makeRepository sends 0 stars, no description, public)
    vi.mocked(verifyRepositoryIdentities).mockResolvedValue([
      {
        outcome: 'confirmed' as const,
        repository: {
          id: 4242,
          owner: 'laststance',
          name: 'free-repo',
          stargazers_count: 4321,
          language: 'TypeScript',
          topics: ['kanban', 'react'],
          description: 'the GitHub answer',
          visibility: 'private' as const,
          updated_at: '2026-06-06T00:00:00Z',
        },
      },
    ])
    const { insert } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
      repocardMaybeSingle: { data: { order: 0 }, error: null },
      insert: { data: [], error: null },
    })

    // Act
    await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert: the card stores the id and the display fields GitHub answered
    // with — the request fixture claims different ones (0 stars, no
    // description), so an insert of caller-sent values fails this check.
    expect(insert).toHaveBeenCalledWith([
      {
        board_id: 'board-1',
        status_id: 'status-1',
        repo_owner: 'laststance',
        repo_name: 'free-repo',
        github_repo_id: 4242,
        order: 1,
        meta: {
          stars: 4321,
          language: 'TypeScript',
          topics: ['kanban', 'react'],
          visibility: 'private',
          description: 'the GitHub answer',
          updatedAt: '2026-06-06T00:00:00Z',
          githubId: 4242,
        },
      },
    ])
  })

  test('adds a repository whose name is still on a card with a different GitHub id, and moves that card to its current name', async () => {
    // Arrange: the card was confirmed as repository 99 and still spells free-repo
    const { insert, cardUpdate } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: '00000000-0000-4000-8000-0000000000c2',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            github_repo_id: 99,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
      repocardMaybeSingle: { data: { order: 0 }, error: null },
      insert: { data: [], error: null },
    })

    // Act
    await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(lookupRepositoryByGitHubId).toHaveBeenCalledWith(99)
    expect(cardUpdate).toHaveBeenCalledWith({
      repo_owner: 'laststance',
      repo_name: 'moved-99',
    })
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        repo_owner: 'laststance',
        repo_name: 'free-repo',
        github_repo_id: 1001,
      }),
    ])
  })

  test('adds nothing when the repository that lost its name cannot take its new one', async () => {
    // Arrange: GitHub calls repository 99 moved-99 now, and another card or
    // memory of the user has that name
    const { insert } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: '00000000-0000-4000-8000-0000000000c2',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            github_repo_id: 99,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
      repocardUpdate: {
        data: null,
        error: {
          code: '23505',
          message: 'another repository has a memory with this name',
        },
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Another repository already saved that name',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  test('gives the card of a renamed repository its new name when it is asked for under that name', async () => {
    // Arrange: repository 1001 was old-name when it was added
    const { insert, cardUpdate } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: '00000000-0000-4000-8000-0000000000c2',
            repo_owner: 'laststance',
            repo_name: 'old-name',
            github_repo_id: 1001,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(cardUpdate).toHaveBeenCalledWith({
      repo_owner: 'laststance',
      repo_name: 'free-repo',
    })
    expect(insert).not.toHaveBeenCalled()
    expect(result).toEqual({
      success: true,
      data: {
        addedCount: 0,
        cards: [],
        skipped: [
          {
            fullName: 'laststance/free-repo',
            reason: 'other-board',
            message: 'laststance/free-repo is already on board "Work Projects"',
            boardId: 'board-2',
            boardName: 'Work Projects',
          },
        ],
      },
    })
  })

  // Value: protects=a repository that is added to a second board has one name on both; fails_when=the add is refused, or only one of the cards is renamed; why_new=a repository can be on several boards; seam=the database is a stand-in; no_claim=that the statement names both cards, see several-boards-data-access.spec.ts
  test('adds a renamed repository to a further board and gives its other cards the new name in one update', async () => {
    // Arrange: 1001 was old-name when it was added to two boards
    const cardOn = (id: string, name: string, position: number) => ({
      id: `card-on-${id}`,
      repo_owner: 'laststance',
      repo_name: 'old-name',
      github_repo_id: 1001,
      board: { id, user_id: 'user-1', name, position },
    })
    const { insert, cardUpdate } = signInWithSupabaseStub({
      repocard: {
        data: [cardOn('board-2', 'Work', 0), cardOn('board-3', 'Inbox', 1)],
        error: null,
      },
      isAllowedOnSeveralBoards: true,
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(result.success).toBe(true)
    expect(cardUpdate).toHaveBeenCalledExactlyOnceWith({
      repo_owner: 'laststance',
      repo_name: 'free-repo',
    })
    expect(insert).toHaveBeenCalledOnce()
  })

  test('adds nothing and says so when two repositories have exchanged their names on GitHub', async () => {
    // Arrange: 1001 was other-repo and 99 was free-repo when they were added.
    // Neither card can take its new name first
    vi.mocked(lookupRepositoryByGitHubId).mockResolvedValueOnce(
      confirmedRepository('laststance', 'other-repo', 99),
    )
    const { insert, cardUpdate } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: '00000000-0000-4000-8000-0000000000c1',
            repo_owner: 'laststance',
            repo_name: 'other-repo',
            github_repo_id: 1001,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
          {
            id: '00000000-0000-4000-8000-0000000000c2',
            repo_owner: 'laststance',
            repo_name: 'free-repo',
            github_repo_id: 99,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
      repocardUpdate: {
        data: null,
        error: { code: '23505', message: 'duplicate key value' },
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert: "already on this board" would name the card of the other one
    expect(result).toEqual({
      success: false,
      error: 'Another repository already saved that name',
    })
    expect(cardUpdate.mock.calls).toEqual([
      [{ repo_owner: 'laststance', repo_name: 'other-repo' }],
    ])
    expect(insert).not.toHaveBeenCalled()
  })

  test('still says where a renamed repository is when its new name is taken here', async () => {
    // Arrange
    const { insert } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: '00000000-0000-4000-8000-0000000000c2',
            repo_owner: 'laststance',
            repo_name: 'old-name',
            github_repo_id: 1001,
            board: { id: 'board-2', user_id: 'user-1', name: 'Work Projects' },
          },
        ],
        error: null,
      },
      repocardUpdate: {
        data: null,
        error: { code: '23505', message: 'duplicate key value' },
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(insert).not.toHaveBeenCalled()
    expect(result.success && result.data.skipped[0]?.message).toBe(
      'laststance/free-repo is already on board "Work Projects"',
    )
  })

  test('adds nothing when GitHub does not confirm the repository', async () => {
    // Arrange
    vi.mocked(verifyRepositoryIdentities).mockResolvedValue([
      { outcome: 'unavailable' },
    ])
    const { insert } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'free-repo'),
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'Could not confirm the repository with GitHub. Try again.',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  // Value: protects=a repository added again shows the comment it kept, on the new card, without a reload (issue #216); fails_when=the insert stops selecting projectinfo or the comment is not mapped to CreatedRepoCard.comment; why_new=the add test only covers a repository with nothing saved; seam=none; no_claim=that the database returns the row (repository-memory.spec.ts runs it against PostgREST)
  test('gives a card added again the comment its repository kept', async () => {
    // Arrange
    signInWithSupabaseStub({
      repocard: { data: [], error: null },
      repocardMaybeSingle: { data: null, error: null },
      insert: {
        data: [
          {
            id: 'card-10',
            board_id: 'board-1',
            status_id: 'status-1',
            repo_owner: 'laststance',
            repo_name: 'nsx',
            order: 0,
            meta: { stars: 0, visibility: 'public', githubId: 1001 },
            created_at: '2026-10-14T00:00:00Z',
            updated_at: '2026-10-14T00:00:00Z',
            projectinfo: {
              comment: 'v2.0リリース準備中',
              comment_color: 'blue',
              // Hidden before the card was removed: it stays hidden
              show_comment: false,
            },
          },
        ],
        error: null,
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'nsx'),
    ])

    // Assert
    expect(result.success && result.data.cards[0]?.comment).toEqual({
      comment: 'v2.0リリース準備中',
      color: 'blue',
      showComment: false,
    })
  })

  // Value: protects=a repository added again gets the v1 plan it kept on its new card, without a reload; fails_when=the kept row's plan is not mapped to CreatedRepoCard.v1Plan; why_new=every add test expects v1Plan null; seam=none; no_claim=that the insert selects the v1 columns (this stub answers any select), that PostgREST returns them, or that the page puts the plan on the card (BoardPageClient)
  test('gives a card added again the v1 plan its repository kept', async () => {
    // Arrange
    signInWithSupabaseStub({
      repocard: { data: [], error: null },
      repocardMaybeSingle: { data: null, error: null },
      insert: {
        data: [
          {
            id: 'card-10',
            board_id: 'board-1',
            status_id: 'status-1',
            repo_owner: 'laststance',
            repo_name: 'nsx',
            order: 0,
            meta: { stars: 0, visibility: 'public', githubId: 1001 },
            created_at: '2026-10-14T00:00:00Z',
            updated_at: '2026-10-14T00:00:00Z',
            projectinfo: {
              comment: '',
              comment_color: 'primary',
              show_comment: null,
              v1_definition: 'A user can read a blog post on a phone.',
              v1_steps: [{ text: 'pnpm test passes', done: true }],
              v1_proof_url: null,
              v1_release_url: null,
              v1_approved_at: '2026-12-26T09:00:00+00:00',
              v1_done_at: null,
            },
          },
        ],
        error: null,
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'nsx'),
    ])

    // Assert
    expect(result.success && result.data.cards[0]?.v1Plan).toEqual({
      definition: 'A user can read a blog post on a phone.',
      steps: [{ text: 'pnpm test passes', done: true }],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: null,
    })
  })

  // Value: protects=a request whose repositories are not a list is refused
  //   before the database is touched;
  //   fails_when=the schema check is removed or moved after the board query,
  //   so a single object reaches splitRequestedRepos and the action crashes
  //   mid-way;
  //   why_new=the markup test sends a well-formed list; nothing sends a
  //   payload of the wrong shape;
  //   seam=none
  test('refuses a payload that is not a list of repositories before running any query', async () => {
    // Arrange
    const { from } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })
    // What a tampered browser request could carry: one repository, no list
    const singleRepositoryPayload: GitHubRepository[] = JSON.parse(
      '{"id":1001,"name":"gitbox","owner":{"login":"laststance"}}',
    )

    // Act
    const result = await addRepositoriesToBoard(
      'board-1',
      'status-1',
      singleRepositoryPayload,
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(from).not.toHaveBeenCalled()
  })

  // Value: protects=a statusId naming another board's column never reaches
  //   the rename release or the insert — the MCP tool accepts any column id;
  //   fails_when=the column check is skipped or moved after them, or loses
  //   its board_id filter — the stub applies the filters the query sends,
  //   so an id-only lookup finds the column of another board;
  //   why_new=the statusId↔boardId check is new; seam=none;
  //   no_claim=which tables the core reads before it
  test('refuses a column that is not on the board before any release or insert', async () => {
    // Arrange: the column exists — on board-2. The statuslist stub answers
    // by the filters the query actually applied, the way the table would:
    // without the `board_id` filter the lookup finds it and the card lands
    // on another board's column.
    const foreignColumn = { id: 'status-other-board', board_id: 'board-2' }
    const insert = vi.fn(() => makeQuery({ data: [], error: null }))
    const from = vi.fn((table: string) => {
      if (table === 'statuslist') {
        const filters: Array<['id' | 'board_id', string]> = []
        const query = {
          select: () => query,
          eq: (column: 'id' | 'board_id', value: string) => {
            filters.push([column, value])
            return query
          },
          maybeSingle: async () => ({
            data:
              [foreignColumn].find((row) =>
                filters.every(([column, value]) => row[column] === value),
              ) ?? null,
            error: null,
          }),
        }
        return query
      }
      if (table === 'board') {
        return makeQuery({
          data: { id: 'board-1', user_id: 'user-1' },
          error: null,
        })
      }
      if (table === 'repocard') {
        return makeQuery({ data: [], error: null }, { insert })
      }
      if (table === 'user_settings') {
        return makeQuery({
          data: {
            allow_repository_on_several_boards: false,
          },
          error: null,
        })
      }
      throw new Error(`Unexpected table read: ${table}`)
    })
    vi.mocked(getCachedClaims).mockResolvedValue({
      supabase: { from, rpc: vi.fn() },
      claims: { sub: 'user-1' },
    } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)

    // Act
    const result = await addRepositoriesToBoard(
      'board-1',
      'status-other-board',
      [makeRepository('laststance', 'free-repo')],
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'That column is not on this board',
    })
    expect(verifyRepositoryIdentities).not.toHaveBeenCalled()
    expect(lookupRepositoryByGitHubId).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  test('explains that nothing was added when another tab placed the repository first', async () => {
    // Arrange
    signInWithSupabaseStub({
      repocard: { data: [], error: null },
      insert: {
        data: null,
        error: {
          code: '23505',
          message:
            'duplicate key value violates unique constraint "repocard_unique_repo_per_user"',
        },
      },
    })

    // Act
    const result = await addRepositoriesToBoard('board-1', 'status-1', [
      makeRepository('laststance', 'gitbox'),
    ])

    // Assert
    expect(result).toEqual({
      success: false,
      error:
        'Nothing was added. One of the selected repositories was just placed on a board. The list is refreshing.',
    })
  })
})

// The MCP server adds for an agent, with a GitHub token that belongs to the
// server and not to the user
describe('addRepositoriesToBoardCore for an agent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  /** Add one repository the way the MCP tool does. */
  async function addAsAgent(
    from: ReturnType<typeof signInWithSupabaseStub>['from'],
    name: string,
  ) {
    return addRepositoriesToBoardCore({
      supabase: { from } as never,
      userId: 'user-1',
      githubToken: 'fake-server-token',
      boardId: 'board-1',
      repos: [{ owner: { login: 'octocat' }, name }],
      isPublicOnly: true,
      maxBackfillMs: 5_000,
    })
  }

  // Value: protects=nobody learns through an agent that a private repository
  //   exists; fails_when=the two refusals differ, or the private one is added;
  //   why_new=the server had one user, whose repositories these were;
  //   seam=none; no_claim=what GitHub answers for a repository its token
  //   cannot see
  test('refuses a private repository in the words of one that does not exist', async () => {
    // Arrange
    const { from, insert } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })
    const hidden = confirmedRepository('octocat', 'secret-plans')
    vi.mocked(verifyRepositoryIdentities)
      .mockResolvedValueOnce([
        {
          ...hidden,
          repository: { ...hidden.repository, visibility: 'private' },
        },
      ])
      .mockResolvedValueOnce([{ outcome: 'gone' }])

    // Act
    const privateAdd = addAsAgent(from, 'secret-plans')
    await expect(privateAdd).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    const missingAdd = addAsAgent(from, 'no-such-repository')

    // Assert
    await expect(missingAdd).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    expect(insert).not.toHaveBeenCalled()
  })

  test('refuses an internal repository, and one whose visibility GitHub does not name', async () => {
    // Arrange
    const { from, insert } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
    })
    const { outcome, repository } = confirmedRepository('octocat', 'plans')
    vi.mocked(verifyRepositoryIdentities)
      .mockResolvedValueOnce([
        { outcome, repository: { ...repository, visibility: 'internal' } },
      ])
      .mockResolvedValueOnce([
        { outcome, repository: { ...repository, visibility: undefined } },
      ])

    // Act and assert
    await expect(addAsAgent(from, 'plans')).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    await expect(addAsAgent(from, 'plans')).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    expect(insert).not.toHaveBeenCalled()
  })

  test('says where a private repository already is when the user has a card of it', async () => {
    // Arrange: the card was added in the app, GitHub confirmed its id then
    const { from, insert } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: 'card-1',
            board_id: 'board-1',
            repo_owner: 'octocat',
            repo_name: 'secret-plans',
            github_repo_id: 77,
            board: { id: 'board-1', name: 'Work' },
          },
        ],
        error: null,
      },
    })
    vi.mocked(verifyRepositoryIdentities).mockResolvedValueOnce([
      { outcome: 'gone' },
    ])

    // Act
    const result = await addAsAgent(from, 'secret-plans')

    // Assert
    expect(result.addedCount).toBe(0)
    expect(result.skipped).toMatchObject([
      { fullName: 'octocat/secret-plans', reason: 'this-board' },
    ])
    expect(insert).not.toHaveBeenCalled()
  })

  // Value: protects=the user hears how a private repository gets on a second board: the token of the server cannot confirm it; fails_when=it is added unconfirmed, or refused in the words of one that does not exist; why_new=a repository can be on several boards; seam=GitHub is a stand-in; no_claim=none beyond protects
  test('says who can add a private repository to a second board', async () => {
    // Arrange
    const { from, insert } = signInWithSupabaseStub({
      repocard: {
        data: [
          {
            id: 'card-2',
            repo_owner: 'octocat',
            repo_name: 'secret-plans',
            github_repo_id: 77,
            board: { id: 'board-2', name: 'Work', position: 0 },
          },
        ],
        error: null,
      },
      isAllowedOnSeveralBoards: true,
    })
    vi.mocked(verifyRepositoryIdentities).mockResolvedValueOnce([
      { outcome: 'gone' },
    ])

    // Act
    const result = await addAsAgent(from, 'secret-plans')

    // Assert
    expect(result.skipped.map(({ message }) => message)).toEqual([
      'octocat/secret-plans is already on board "Work". The user can add it to a second board in GitBox.',
    ])
    expect(insert).not.toHaveBeenCalled()
  })

  /** One card of the user, "octocat/plans", whose confirmed id is 77. */
  const CARD_NAMED_PLANS = {
    repocard: {
      data: [
        {
          id: 'card-1',
          board_id: 'board-1',
          repo_owner: 'octocat',
          repo_name: 'plans',
          github_repo_id: 77,
          board: { id: 'board-1', name: 'Work' },
        },
      ],
      error: null,
    },
  }

  // Value: protects=links of one repository are not saved on the card of
  //   another; fails_when=a card is matched by its name while GitHub is
  //   silent, or against the id GitHub gave; why_new=an agent hears where a
  //   repository is when the add is refused; seam=none; no_claim=none beyond
  //   protects
  test('does not take the card of an older repository for the one asked about', async () => {
    // Arrange: GitHub gives no answer, then names another repository, private
    const { from, insert } = signInWithSupabaseStub(CARD_NAMED_PLANS)
    const other = confirmedRepository('octocat', 'plans')
    vi.mocked(verifyRepositoryIdentities)
      .mockResolvedValueOnce([{ outcome: 'unavailable' }])
      .mockResolvedValueOnce([
        {
          ...other,
          repository: { ...other.repository, id: 88, visibility: 'private' },
        },
      ])

    // Act and assert
    await expect(addAsAgent(from, 'plans')).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    await expect(addAsAgent(from, 'plans')).rejects.toHaveProperty(
      'message',
      'Could not confirm the repository with GitHub. Try again.',
    )
    expect(insert).not.toHaveBeenCalled()
  })

  // Value: protects=a repository that was renamed does not get a second card
  //   through an agent; fails_when=the old cards without an id are left
  //   unconfirmed, or without a time limit; why_new=an agent's add skipped
  //   them; seam=none; no_claim=how the backfill finds the renamed card
  test('confirms the older cards of the user first, within a time limit', async () => {
    // Arrange
    const { from } = signInWithSupabaseStub({
      repocard: { data: [], error: null },
      repocardMaybeSingle: { data: null, error: null },
    })
    vi.mocked(verifyRepositoryIdentities).mockResolvedValueOnce([
      confirmedRepository('octocat', 'open-plans'),
    ])

    // Act
    await addAsAgent(from, 'open-plans')

    // Assert
    expect(backfillVerifiedRepositoryIds).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      'user-1',
      'fake-server-token',
      5_000,
    )
  })
})

describe('moveCardToBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test.each([
    {
      refusal: 'the card does not exist',
      tables: {
        repocardSingle: { data: null, error: { message: 'no rows' } },
      },
    },
    {
      refusal: "the card sits on another user's board",
      tables: {
        repocardSingle: {
          data: {
            id: '00000000-0000-0000-0000-000000000301',
            repo_owner: 'laststance',
            repo_name: 'gitbox',
            board: { user_id: 'user-2' },
          },
          error: null,
        },
      },
    },
    {
      refusal: 'the target board is not one of the user',
      tables: {
        board: { data: null, error: { message: 'no rows' } },
      },
    },
    {
      refusal: 'the column is not on the target board',
      tables: {
        statuslist: { data: null, error: { message: 'no rows' } },
      },
    },
  ])(
    'moves nothing and gives no detail away when $refusal',
    async ({ tables }) => {
      // Arrange: everything is in order except the one answer of this case
      const { rpc } = signInWithSupabaseStub({
        board: {
          data: { id: '00000000-0000-0000-0000-000000000102' },
          error: null,
        },
        statuslist: {
          data: { id: '00000000-0000-0000-0000-000000000211' },
          error: null,
        },
        repocard: { data: [], error: null },
        repocardSingle: {
          data: {
            id: '00000000-0000-0000-0000-000000000301',
            repo_owner: 'laststance',
            repo_name: 'gitbox',
            board: { user_id: 'user-1' },
          },
          error: null,
        },
        ...tables,
      })

      // Act
      const result = await moveCardToBoard(
        '00000000-0000-0000-0000-000000000301',
        '00000000-0000-0000-0000-000000000102',
        '00000000-0000-0000-0000-000000000211',
      )

      // Assert: the database function that moves the card was never called
      expect(result).toEqual({
        success: false,
        error: 'An unexpected error occurred',
      })
      expect(rpc).not.toHaveBeenCalled()
    },
  )

  test('reports a move the database refused and tells the user nothing about the reason', async () => {
    // Arrange: every check passes and the database function fails
    const databaseError = {
      code: '40P01',
      message: 'deadlock detected',
    }
    signInWithSupabaseStub({
      board: {
        data: { id: '00000000-0000-0000-0000-000000000102' },
        error: null,
      },
      statuslist: {
        data: { id: '00000000-0000-0000-0000-000000000211' },
        error: null,
      },
      repocard: { data: [], error: null },
      repocardSingle: {
        data: {
          id: '00000000-0000-0000-0000-000000000301',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          board: { user_id: 'user-1' },
        },
        error: null,
      },
      rpc: { data: null, error: databaseError },
    })

    // Act
    const result = await moveCardToBoard(
      '00000000-0000-0000-0000-000000000301',
      '00000000-0000-0000-0000-000000000102',
      '00000000-0000-0000-0000-000000000211',
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'An unexpected error occurred',
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(databaseError, {
      extra: {
        context: 'move_card_to_board RPC',
        cardId: '00000000-0000-0000-0000-000000000301',
        targetBoardId: '00000000-0000-0000-0000-000000000102',
      },
    })
  })

  // Value: protects=who moves a card to a board that has its repository hears that, and we hear of no error; fails_when=it says "An unexpected error occurred" (issue #212), or Sentry gets a report for it; why_new=a repository can be on several boards; seam=the database is a stand-in; no_claim=that the board is not offered, see MoveToAnotherBoardDialog.test.tsx
  test('names the board that has the repository already', async () => {
    // Arrange
    signInWithSupabaseStub({
      board: {
        data: { id: '00000000-0000-0000-0000-000000000102', name: 'Work' },
        error: null,
      },
      statuslist: {
        data: { id: '00000000-0000-0000-0000-000000000211' },
        error: null,
      },
      repocard: { data: [], error: null },
      repocardSingle: {
        data: {
          id: '00000000-0000-0000-0000-000000000301',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          board: { user_id: 'user-1' },
        },
        error: null,
      },
      rpc: {
        data: null,
        error: {
          code: '23505',
          message:
            'duplicate key value violates unique constraint "repocard_unique_github_repo_per_board"',
        },
      },
    })

    // Act
    const result = await moveCardToBoard(
      '00000000-0000-0000-0000-000000000301',
      '00000000-0000-0000-0000-000000000102',
      '00000000-0000-0000-0000-000000000211',
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'laststance/gitbox is already on board "Work"',
    })
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  // Value: protects=a move whose answer from the database was lost is not reported as refused: the card may be on the other board; fails_when=every error of the database function is answered as a refusal; why_new=the test above has the database refuse with a code of its own; seam=none; no_claim=which codes count as an answer of the database (did-database-refuse.test.ts)
  test('says the move could not be confirmed, with the code MOVE_UNCONFIRMED, when the database gave no answer', async () => {
    // Arrange: every check passes and the request to the database function
    // was lost on the way, as the Supabase client reports it
    const lostAnswer = { code: '', message: 'TypeError: fetch failed' }
    signInWithSupabaseStub({
      board: {
        data: { id: '00000000-0000-0000-0000-000000000102' },
        error: null,
      },
      statuslist: {
        data: { id: '00000000-0000-0000-0000-000000000211' },
        error: null,
      },
      repocard: { data: [], error: null },
      repocardSingle: {
        data: {
          id: '00000000-0000-0000-0000-000000000301',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          board: { user_id: 'user-1' },
        },
        error: null,
      },
      rpc: { data: null, error: lostAnswer },
    })

    // Act
    const result = await moveCardToBoard(
      '00000000-0000-0000-0000-000000000301',
      '00000000-0000-0000-0000-000000000102',
      '00000000-0000-0000-0000-000000000211',
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error:
        'Could not confirm that the card was moved. Check the board before trying again.',
      errorCode: 'MOVE_UNCONFIRMED',
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(lostAnswer, {
      extra: {
        context: 'move_card_to_board RPC',
        cardId: '00000000-0000-0000-0000-000000000301',
        targetBoardId: '00000000-0000-0000-0000-000000000102',
      },
    })
  })

  // Value: protects=a call to the database that throws instead of answering is not reported as a refusal either; fails_when=the action lets the guard turn the thrown error into "An unexpected error occurred", which the dialog reads as "nothing happened"; why_new=the cases above get an error object, as the Supabase client normally returns; seam=none; no_claim=whether the client ever throws in production (it is written not to)
  test('says the move could not be confirmed when the call to the database throws instead of answering', async () => {
    // Arrange: every check passes and the call itself throws
    const thrownError = new TypeError('fetch failed')
    const { rpc } = signInWithSupabaseStub({
      board: {
        data: { id: '00000000-0000-0000-0000-000000000102' },
        error: null,
      },
      statuslist: {
        data: { id: '00000000-0000-0000-0000-000000000211' },
        error: null,
      },
      repocard: { data: [], error: null },
      repocardSingle: {
        data: {
          id: '00000000-0000-0000-0000-000000000301',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          board: { user_id: 'user-1' },
        },
        error: null,
      },
    })
    rpc.mockRejectedValue(thrownError)

    // Act
    const result = await moveCardToBoard(
      '00000000-0000-0000-0000-000000000301',
      '00000000-0000-0000-0000-000000000102',
      '00000000-0000-0000-0000-000000000211',
    )

    // Assert
    expect(result).toEqual({
      success: false,
      error:
        'Could not confirm that the card was moved. Check the board before trying again.',
      errorCode: 'MOVE_UNCONFIRMED',
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(thrownError, {
      extra: {
        context: 'move_card_to_board RPC',
        cardId: '00000000-0000-0000-0000-000000000301',
        targetBoardId: '00000000-0000-0000-0000-000000000102',
      },
    })
  })

  test('moves a card again that is already on the target board, so a move whose answer was lost can be repeated', async () => {
    // Arrange: an earlier request moved the card to board 102, and its answer
    // never reached the browser
    const { rpc } = signInWithSupabaseStub({
      board: {
        data: { id: '00000000-0000-0000-0000-000000000102' },
        error: null,
      },
      statuslist: {
        data: { id: '00000000-0000-0000-0000-000000000211' },
        error: null,
      },
      repocard: { data: [], error: null },
      // The card being moved, owned by the signed-in user
      repocardSingle: {
        data: {
          id: '00000000-0000-0000-0000-000000000301',
          board_id: '00000000-0000-0000-0000-000000000102',
          repo_owner: 'laststance',
          repo_name: 'gitbox',
          board: { user_id: 'user-1' },
        },
        error: null,
      },
      rpc: { data: null, error: null },
    })

    // Act
    const result = await moveCardToBoard(
      '00000000-0000-0000-0000-000000000301',
      '00000000-0000-0000-0000-000000000102',
      '00000000-0000-0000-0000-000000000211',
    )

    // Assert
    expect(result).toEqual({ success: true, data: undefined })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('move_card_to_board', {
      p_card_id: '00000000-0000-0000-0000-000000000301',
      p_target_board_id: '00000000-0000-0000-0000-000000000102',
      p_target_status_id: '00000000-0000-0000-0000-000000000211',
    })
  })
})
