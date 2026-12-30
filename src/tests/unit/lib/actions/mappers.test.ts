/**
 * Unit Tests: remapBoardEmbed (PostgREST board embed → domain bundle)
 *
 * remapBoardEmbed is the pure/synchronous core of the /board/[id] read-path
 * optimization: it turns ONE nested PostgREST embed into the exact shape the
 * old multi-query path produced. These specs lock in the behaviors that would
 * silently break the board if they regressed — child ordering, comment-map
 * parity, and the default comment for a card without project info.
 *
 * Out of scope here (and why): the async getBoardBundle contract — an embed
 * error is thrown, null data stays null, a board with no columns gets the
 * defaults, and a full page is read on — lives in board-data.test.ts. What PostgREST
 * returns for a missing board, an empty column list and a board past the row
 * cap lives in e2e/logged-in/board-bundle-db-contract.spec.ts. projectinfo:null
 * here means a card without project info; these tests only prove the remap
 * fills the default for it.
 *
 * @see src/lib/actions/mappers.ts
 */

import { describe, test, expect } from 'vitest'

import { remapBoardEmbed, type BoardBundleRow } from '@/lib/actions/mappers'
import type { Tables } from '@/lib/supabase/types'

const TIMESTAMP = '2026-04-21T12:00:00.000Z'

/** A single embedded repocard row (card columns + its one-to-one projectinfo). */
type RepoCardEmbedRow = BoardBundleRow['repocard'][number]

/** Build a valid `board` row; override only the columns a test cares about. */
function makeBoardRow(
  overrides: Partial<Tables<'board'>> = {},
): Tables<'board'> {
  return {
    id: 'board-1',
    name: 'My Board',
    user_id: 'user-1',
    position: 0,
    is_favorite: false,
    settings: null,
    subtitle: null,
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    ...overrides,
  }
}

/** Build a valid `statuslist` row; override only the columns a test cares about. */
function makeStatusListRow(
  overrides: Partial<Tables<'statuslist'>> = {},
): Tables<'statuslist'> {
  return {
    id: 'status-1',
    board_id: 'board-1',
    name: 'Todo',
    color: '#6B7280',
    grid_row: 0,
    grid_col: 0,
    order: 0,
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    ...overrides,
  }
}

/** Build a valid embedded `projectinfo` row; without a v1 plan by default. */
function makeProjectInfoRow(
  overrides: Partial<NonNullable<RepoCardEmbedRow['projectinfo']>>,
): NonNullable<RepoCardEmbedRow['projectinfo']> {
  return {
    comment: null,
    comment_color: null,
    show_comment: null,
    links: null,
    v1_definition: null,
    v1_steps: [],
    v1_proof_url: null,
    v1_release_url: null,
    v1_approved_at: null,
    v1_done_at: null,
    ...overrides,
  }
}

/** Build a valid embedded `repocard` row (projectinfo defaults to null). */
function makeRepoCardRow(
  overrides: Partial<RepoCardEmbedRow> = {},
): RepoCardEmbedRow {
  return {
    id: 'card-1',
    board_id: 'board-1',
    status_id: 'status-1',
    repo_owner: 'laststance',
    repo_name: 'gitbox',
    order: 0,
    meta: null,
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
    projectinfo: null,
    ...overrides,
  }
}

/** Assemble a full BoardBundleRow from optional board / column / card parts. */
function makeBundleRow(
  parts: {
    board?: Tables<'board'>
    statuslist?: BoardBundleRow['statuslist']
    repocard?: BoardBundleRow['repocard']
  } = {},
): BoardBundleRow {
  return {
    ...(parts.board ?? makeBoardRow()),
    statuslist: parts.statuslist ?? [],
    repocard: parts.repocard ?? [],
  }
}

describe('remapBoardEmbed', () => {
  test('orders columns by grid row then grid column so the board renders left-to-right regardless of DB row order', () => {
    // Arrange: columns supplied out of order
    const row = makeBundleRow({
      statuslist: [
        makeStatusListRow({ id: 'col-second', grid_row: 0, grid_col: 1 }),
        makeStatusListRow({ id: 'col-fourth', grid_row: 1, grid_col: 1 }),
        makeStatusListRow({ id: 'col-third', grid_row: 1, grid_col: 0 }),
        makeStatusListRow({ id: 'col-first', grid_row: 0, grid_col: 0 }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.statusLists.map((column) => column.id)).toEqual([
      'col-first',
      'col-second',
      'col-third',
      'col-fourth',
    ])
  })

  test('orders cards by their order field within the bundle', () => {
    // Arrange: cards supplied out of order
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({ id: 'card-c', order: 2 }),
        makeRepoCardRow({ id: 'card-a', order: 0 }),
        makeRepoCardRow({ id: 'card-b', order: 1 }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.repoCards.map((card) => card.id)).toEqual([
      'card-a',
      'card-b',
      'card-c',
    ])
  })

  test('uses the stored comment text and color when projectinfo is present', () => {
    // Arrange
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-1',
          projectinfo: makeProjectInfoRow({
            comment: 'ship it',
            comment_color: 'blue',
          }),
        }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.comments['card-1']).toEqual({
      comment: 'ship it',
      color: 'blue',
      showComment: null,
    })
  })

  test("fills the default 'primary' comment when a card has no projectinfo (parity with the old batch comment fetch)", () => {
    // Arrange: card with no projectinfo row
    const row = makeBundleRow({
      repocard: [makeRepoCardRow({ id: 'card-1', projectinfo: null })],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert ('primary' is DEFAULT_COMMENT_COLOR)
    expect(bundle.comments['card-1']).toEqual({
      comment: '',
      color: 'primary',
      showComment: null,
    })
  })

  test("falls back to the default 'primary' color when comment_color is null", () => {
    // Arrange: projectinfo present but no color stored
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-1',
          projectinfo: makeProjectInfoRow({
            comment: 'note',
            comment_color: null,
          }),
        }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.comments['card-1']).toEqual({
      comment: 'note',
      color: 'primary',
      showComment: null,
    })
  })

  test('produces exactly one comment entry per card so the map never misses a card', () => {
    // Arrange: one card with projectinfo, one without
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-with',
          projectinfo: makeProjectInfoRow({
            comment: 'has',
            comment_color: 'green',
          }),
        }),
        makeRepoCardRow({ id: 'card-without', projectinfo: null }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.comments).toEqual({
      'card-with': { comment: 'has', color: 'green', showComment: null },
      'card-without': { comment: '', color: 'primary', showComment: null },
    })
  })

  test('tells each card whether its repository hides its comment, shows it, or leaves it to the board', () => {
    // Arrange
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-hidden',
          projectinfo: makeProjectInfoRow({ show_comment: false }),
        }),
        makeRepoCardRow({
          id: 'card-shown',
          projectinfo: makeProjectInfoRow({ show_comment: true }),
        }),
        makeRepoCardRow({
          id: 'card-as-board',
          projectinfo: makeProjectInfoRow({ show_comment: null }),
        }),
      ],
    })

    // Act
    const { comments } = remapBoardEmbed(row)

    // Assert
    expect(comments['card-hidden']?.showComment).toBe(false)
    expect(comments['card-shown']?.showComment).toBe(true)
    expect(comments['card-as-board']?.showComment).toBeNull()
  })

  test('hands each card the v1 plan of its repository, and null where there is none', () => {
    // Arrange: a plan, project info without a plan, and no project info
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-planned',
          projectinfo: makeProjectInfoRow({
            v1_definition: 'A user can sign in.',
            v1_steps: [{ text: 'README.md exists', done: true }],
            v1_proof_url: 'https://example.com/runs/1',
            v1_release_url: 'https://example.com/releases/1',
            v1_approved_at: '2026-12-26T09:00:00+00:00',
            v1_done_at: '2026-12-28T09:00:00+00:00',
          }),
        }),
        makeRepoCardRow({
          id: 'card-commented',
          projectinfo: makeProjectInfoRow({ comment: 'no plan yet' }),
        }),
        makeRepoCardRow({ id: 'card-empty', projectinfo: null }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.v1Plans).toEqual({
      'card-planned': {
        definition: 'A user can sign in.',
        steps: [{ text: 'README.md exists', done: true }],
        proofUrl: 'https://example.com/runs/1',
        releaseUrl: 'https://example.com/releases/1',
        approvedAt: '2026-12-26T09:00:00+00:00',
        doneAt: '2026-12-28T09:00:00+00:00',
      },
      'card-commented': null,
      'card-empty': null,
    })
  })

  test('hands each card the addresses of its Website links, in any form the links were saved in, and no other link', () => {
    // Arrange
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-with-website',
          projectinfo: makeProjectInfoRow({
            links: [
              { type: 'vercel', url: 'https://vercel.com/laststance/gitbox' },
              { type: 'website', url: 'https://pandabrew.laststance.io' },
              { type: 'website', url: 'https://docs.laststance.io/start' },
            ],
          }),
        }),
        makeRepoCardRow({
          id: 'card-with-links-from-before-the-types',
          projectinfo: makeProjectInfoRow({
            links: { production: ['https://old.laststance.io'], tracking: [] },
          }),
        }),
        makeRepoCardRow({ id: 'card-without-memory' }),
      ],
    })

    // Act
    const { websiteLinks } = remapBoardEmbed(row)

    // Assert
    expect(websiteLinks).toEqual({
      'card-with-website': [
        'https://pandabrew.laststance.io/',
        'https://docs.laststance.io/start',
      ],
      'card-with-links-from-before-the-types': [],
      'card-without-memory': [],
    })
  })

  test('opens the board although the links of one repository hold something that is no list', () => {
    // Arrange: the column takes any JSON
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-with-odd-links',
          projectinfo: makeProjectInfoRow({
            links: { production: true, tracking: [42] },
          }),
        }),
        makeRepoCardRow({ id: 'card-2' }),
      ],
    })

    // Act
    const { repoCards, websiteLinks } = remapBoardEmbed(row)

    // Assert
    expect(repoCards).toHaveLength(2)
    expect(websiteLinks).toEqual({ 'card-with-odd-links': [], 'card-2': [] })
  })

  test('keeps the website given on GitHub on the card, and drops a value that is no text', () => {
    // Arrange
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          id: 'card-1',
          order: 0,
          meta: { homepage: 'https://pandabrew.laststance.io/' },
        }),
        makeRepoCardRow({ id: 'card-2', order: 1, meta: { homepage: 42 } }),
      ],
    })

    // Act
    const { repoCards } = remapBoardEmbed(row)

    // Assert
    expect(repoCards[0]?.meta.homepage).toBe('https://pandabrew.laststance.io/')
    expect(repoCards[1]?.meta).not.toHaveProperty('homepage')
  })

  test('gives every card the default comment when no card has project info', () => {
    // Arrange: an embed where projectinfo is null for every card
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({ id: 'card-1', projectinfo: null }),
        makeRepoCardRow({ id: 'card-2', projectinfo: null }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert: only the default shape
    expect(bundle.comments).toEqual({
      'card-1': { comment: '', color: 'primary', showComment: null },
      'card-2': { comment: '', color: 'primary', showComment: null },
    })
  })

  test('returns empty status lists when the board has no columns (the caller creates defaults, not the remap)', () => {
    // Arrange: a board with no columns and no cards
    const row = makeBundleRow({ statuslist: [], repocard: [] })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.statusLists).toEqual([])
    expect(bundle.repoCards).toEqual([])
    expect(bundle.comments).toEqual({})
  })

  test('keeps the GitHub id stored on a card', () => {
    // Arrange
    const row = makeBundleRow({
      repocard: [
        makeRepoCardRow({
          meta: {
            stars: 3,
            githubId: 42,
            description: 'Kept',
          },
        }),
      ],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert
    expect(bundle.repoCards[0]?.meta).toEqual({
      stars: 3,
      updatedAt: undefined,
      visibility: undefined,
      language: undefined,
      topics: undefined,
      description: 'Kept',
      githubId: 42,
    })
    expect(bundle.repoCards[0]?.description).toBe('Kept')
  })

  test('returns the plain board row without the embedded statuslist/repocard children', () => {
    // Arrange: a fully populated bundle
    const row = makeBundleRow({
      board: makeBoardRow({ id: 'board-9', name: 'Roadmap' }),
      statuslist: [makeStatusListRow()],
      repocard: [makeRepoCardRow()],
    })

    // Act
    const bundle = remapBoardEmbed(row)

    // Assert: board columns survive, embedded children are stripped off
    expect(bundle.board.id).toBe('board-9')
    expect(bundle.board.name).toBe('Roadmap')
    expect('statuslist' in bundle.board).toBe(false)
    expect('repocard' in bundle.board).toBe(false)
  })
})
