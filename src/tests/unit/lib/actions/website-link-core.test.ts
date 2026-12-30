/**
 * Unit Tests: saving the website a card's title opens
 *
 * What a save does to the other links of the repository, and what happens when
 * another tab or an agent saved a website since the dialog was opened.
 *
 * @see src/lib/actions/website-link-core.ts
 */

import { describe, expect, test, vi } from 'vitest'

import { setWebsiteCore } from '@/lib/actions/website-link-core'

import { createV1PlanDatabase, GITBOX_MEMORY } from '../v1-plan-database'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/github/verify-repository-identity', () => ({
  lookupRepositoryByGitHubId: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

const VERCEL = { type: 'vercel', url: 'https://vercel.com/laststance/gitbox' }
const SENTRY = { type: 'sentry', url: 'https://laststance.sentry.io/' }

/** A database whose repository has these links. */
const databaseWithLinks = (links: unknown) =>
  createV1PlanDatabase({ memory: { ...GITBOX_MEMORY, links } })

describe('saving a website', () => {
  test('adds it after the other links, and the note stays', async () => {
    // Arrange
    const { supabase, database } = databaseWithLinks([VERCEL, SENTRY])

    // Act
    const websites = await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      [],
      ' https://gitbox.test ',
    )

    // Assert: in the form a page shows
    expect(websites).toEqual(['https://gitbox.test/'])
    expect(database.memory).toMatchObject({
      note: 'the note that must survive',
      links: [VERCEL, SENTRY, { type: 'website', url: 'https://gitbox.test/' }],
    })
  })

  test('saves the first thing of a repository without a memory', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const websites = await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      [],
      'https://gitbox.test',
    )

    // Assert
    expect(websites).toEqual(['https://gitbox.test/'])
    expect(database.memory).toMatchObject({
      user_id: 'user-1',
      repo_name: 'gitbox',
      links: [{ type: 'website', url: 'https://gitbox.test/' }],
    })
  })

  test('replaces the one it showed in its place', async () => {
    // Arrange: saved in the note dialog, which keeps what was typed
    const { supabase, database } = databaseWithLinks([
      VERCEL,
      { type: 'website', url: 'https://old.test' },
      SENTRY,
    ])

    // Act
    await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      ['https://old.test/'],
      'https://new.test/',
    )

    // Assert
    expect(database.memory?.links).toEqual([
      VERCEL,
      { type: 'website', url: 'https://new.test/' },
      SENTRY,
    ])
  })

  test('keeps the links a repository saved before links had a type', async () => {
    // Arrange
    const { supabase, database } = databaseWithLinks({
      production: ['https://live.test'],
      tracking: ['https://sentry.test'],
    })

    // Act
    await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      [],
      'https://gitbox.test',
    )

    // Assert
    expect(database.memory?.links).toEqual([
      { type: 'production', url: 'https://live.test' },
      { type: 'tracking', url: 'https://sentry.test' },
      { type: 'website', url: 'https://gitbox.test/' },
    ])
  })
})

describe('saving an empty field', () => {
  test('removes the website it showed and leaves a second one, which the title opens then', async () => {
    // Arrange
    const { supabase, database } = databaseWithLinks([
      { type: 'website', url: 'https://first.test' },
      { type: 'website', url: 'https://second.test' },
    ])

    // Act
    const websites = await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      ['https://first.test/', 'https://second.test/'],
      '',
    )

    // Assert
    expect(websites).toEqual(['https://second.test/'])
    expect(database.memory?.links).toEqual([
      { type: 'website', url: 'https://second.test' },
    ])
  })
})

describe('a second try of a removal whose answer was lost', () => {
  test.each([
    ['another website', ['https://first.test', 'https://second.test']],
    ['the same address twice', ['https://first.test', 'https://first.test']],
  ])(
    'leaves the next website alone: a repository with %s',
    async (_name, urls) => {
      // Arrange: the first try was stored
      const { supabase, database } = databaseWithLinks(
        urls.map((url) => ({ type: 'website', url })),
      )
      const shownWebsites = urls.map((url) => `${url}/`)
      await setWebsiteCore(supabase, 'user-1', 'card-1', shownWebsites, '')

      // Act: the dialog still knows the websites from before
      const websites = await setWebsiteCore(
        supabase,
        'user-1',
        'card-1',
        shownWebsites,
        '',
      )

      // Assert
      expect(websites).toEqual([`${urls[1]}/`])
      expect(database.memory?.links).toEqual([
        { type: 'website', url: urls[1] },
      ])
    },
  )
})

describe('a website that was saved elsewhere since the dialog opened', () => {
  test.each([
    ['another address', 'https://mine.test'],
    ['an empty field', ''],
  ])(
    'is not written over by %s, and the refusal says why',
    async (_name, website) => {
      // Arrange
      const { supabase, database } = databaseWithLinks([
        { type: 'website', url: 'https://agent.test' },
      ])

      // Act
      const save = setWebsiteCore(supabase, 'user-1', 'card-1', [], website)

      // Assert
      await expect(save).rejects.toMatchObject({
        message: 'The website was changed elsewhere. Nothing was saved.',
        errorCode: 'WEBSITE_CHANGED',
      })
      expect(database.writes).toBe(0)
    },
  )

  test('counts as saved when it is the same address: the second try after a save without an answer', async () => {
    // Arrange
    const { supabase, database } = databaseWithLinks([
      { type: 'website', url: 'https://mine.test' },
    ])

    // Act
    const websites = await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      [],
      'https://mine.test/',
    )

    // Assert
    expect(websites).toEqual(['https://mine.test/'])
    expect(database.writes).toBe(0)
  })

  test('keeps a link that is saved between the read and the write', async () => {
    // Arrange: an agent adds a link once, right before the write
    let hasAgentWritten = false
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...GITBOX_MEMORY, links: [VERCEL] },
      beforeWrite: (stored) => {
        if (hasAgentWritten || !stored.memory) return
        hasAgentWritten = true
        stored.memory = {
          ...stored.memory,
          links: [VERCEL, SENTRY],
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    await setWebsiteCore(
      supabase,
      'user-1',
      'card-1',
      [],
      'https://gitbox.test',
    )

    // Assert
    expect(database.memory?.links).toEqual([
      VERCEL,
      SENTRY,
      { type: 'website', url: 'https://gitbox.test/' },
    ])
  })
})

describe('an address the title cannot open', () => {
  test.each([
    ['gitbox.test', 'URL must start with http:// or https://'],
    ['javascript:alert(1)', 'URL must start with http:// or https://'],
    [
      'https://me@gitbox.test',
      'The address must not contain a user name or password.',
    ],
    [
      `https://gitbox.test/${'x'.repeat(2083)}`,
      'URL too long (max 2083 characters)',
    ],
  ])('is refused: %s', async (website, message) => {
    // Arrange
    const { supabase, database } = databaseWithLinks([VERCEL])

    // Act
    const save = setWebsiteCore(supabase, 'user-1', 'card-1', [], website)

    // Assert
    await expect(save).rejects.toMatchObject({
      name: 'ActionUserError',
      message,
    })
    expect(database.writes).toBe(0)
  })
})

test('a card of someone else is not found', async () => {
  // Arrange
  const { supabase, database } = databaseWithLinks([VERCEL])

  // Act
  const save = setWebsiteCore(
    supabase,
    'user-2',
    'card-1',
    [],
    'https://gitbox.test',
  )

  // Assert
  await expect(save).rejects.toMatchObject({ errorCode: 'CARD_NOT_FOUND' })
  expect(database.writes).toBe(0)
})
