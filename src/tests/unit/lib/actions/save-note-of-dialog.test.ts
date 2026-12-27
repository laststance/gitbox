/**
 * Unit Tests: a save of the note dialog that meets other saves (issue #425)
 *
 * The dialog sends the note and the links it started from. What another tab or
 * an AI agent stored since is kept, or the user is asked. How the two versions
 * are brought together is in `merge-note-edits.test.ts`.
 *
 * @see src/lib/actions/project-info-core.ts
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { upsertProjectInfoCore } from '@/lib/actions/project-info-core'

import {
  createV1PlanDatabase,
  GITBOX_MEMORY,
  type StoredMemory,
} from '../v1-plan-database'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

const DOCS = { type: 'docs', url: 'https://docs.example.com' }
const SENTRY = { type: 'sentry', url: 'https://sentry.example.com' }

/** The repository has a note, a link and an approved plan. */
const SAVED: StoredMemory = {
  ...GITBOX_MEMORY,
  note: 'the saved note',
  links: [DOCS],
  v1_definition: 'A user can sort repositories on a board.',
  v1_steps: [{ text: 'pnpm test passes', done: false }],
  v1_approved_at: '2026-12-26T09:00:00+00:00',
}

/** What the dialog got when it was opened on {@link SAVED}. */
const STARTED_FROM = { note: 'the saved note', links: [DOCS] }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('saving the note dialog', () => {
  test('stores the typed note and links and touches nothing else', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: SAVED })

    // Act
    const save = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      // A row without an address is not a link yet
      { note: 'typed', links: [SENTRY, { type: 'docs', url: '' }] },
      STARTED_FROM,
    )

    // Assert
    expect(save).toEqual({ outcome: 'stored', note: 'typed', links: [SENTRY] })
    expect(database.memory).toEqual({
      ...SAVED,
      note: 'typed',
      links: [SENTRY],
      updated_at: '2026-12-22T01:00:01+00:00',
    })
  })

  test('stores the first note of a repository', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'typed', links: [] },
      { note: '', links: [] },
    )

    // Assert
    expect(database.memory).toMatchObject({
      github_repo_id: 42,
      note: 'typed',
      links: [],
    })
  })

  test('keeps the lines and the link an agent added while the dialog was open', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: {
        ...SAVED,
        note: 'the saved note\nv1 is live.',
        links: [DOCS, SENTRY],
      },
    })

    // Act
    const save = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'the saved note, and more', links: [DOCS] },
      STARTED_FROM,
    )

    // Assert
    expect(save.outcome).toBe('stored')
    expect(JSON.parse(save.note)).toEqual([
      { type: 'p', children: [{ text: 'the saved note, and more' }] },
      { type: 'p', children: [{ text: 'v1 is live.' }] },
    ])
    expect(save.links).toEqual([DOCS, SENTRY])
    expect(database.memory?.note).toBe(save.note)
  })

  test('writes nothing when the note was changed in another way, and answers with the stored one', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...SAVED, note: 'written in another tab' },
    })

    // Act
    const save = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'typed here', links: [DOCS, SENTRY] },
      STARTED_FROM,
    )

    // Assert
    expect(save).toEqual({
      outcome: 'changed',
      note: 'written in another tab',
      links: [DOCS],
    })
    expect(database.writes).toBe(0)
  })

  test('meets a save that lands between its read and its write', async () => {
    // Arrange
    let isFirstWrite = true
    const { supabase, database } = createV1PlanDatabase({
      memory: SAVED,
      beforeWrite: (current) => {
        if (!isFirstWrite) return
        isFirstWrite = false
        current.memory = {
          ...SAVED,
          note: 'written in another tab',
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    const save = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'typed here', links: [DOCS] },
      STARTED_FROM,
    )

    // Assert
    expect(save.outcome).toBe('changed')
    expect(database.memory?.note).toBe('written in another tab')
  })

  test('stores a save once when it is sent again because its answer got lost', async () => {
    // Arrange: an agent had added a line before the first try
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...SAVED, note: 'the saved note\nv1 is live.' },
    })
    const typed = { note: 'rewritten', links: [DOCS] }
    const first = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      typed,
      STARTED_FROM,
    )

    // Act
    const second = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      typed,
      STARTED_FROM,
    )

    // Assert
    expect(second).toEqual(first)
    expect(JSON.parse(second.note)).toEqual([
      { type: 'p', children: [{ text: 'rewritten' }] },
      { type: 'p', children: [{ text: 'v1 is live.' }] },
    ])
    expect(database.writes).toBe(1)
  })

  test('asks the user when the typed and the added text are too long together', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...SAVED, note: `the saved note\n${'y'.repeat(60)}` },
    })

    // Act
    const save = await upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'x'.repeat(19950), links: [DOCS] },
      STARTED_FROM,
    )

    // Assert
    expect(save.outcome).toBe('changed')
    expect(database.writes).toBe(0)
  })

  test.each([
    {
      what: 'a note that is too long',
      data: { note: 'x'.repeat(20001), links: [] },
      message: 'Note must be 20000 characters or less',
    },
    {
      what: 'a link that is no web address',
      data: { note: '', links: [{ type: 'docs', url: 'javascript:alert(1)' }] },
      message: 'URL must start with http:// or https://',
    },
  ])('explains $what and writes nothing', async ({ data, message }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: SAVED })

    // Act
    const saving = upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      data,
      STARTED_FROM,
    )

    // Assert
    await expect(saving).rejects.toMatchObject({
      name: 'ActionUserError',
      message,
    })
    expect(database.writes).toBe(0)
  })

  test('asks for a reload when the page does not say what it started from', async () => {
    // Arrange: a tab from before the dialog sent it
    const { supabase, database } = createV1PlanDatabase({ memory: SAVED })

    // Act
    const saving = upsertProjectInfoCore(
      supabase,
      'user-1',
      'card-1',
      { note: 'typed', links: [] },
      undefined as never,
    )

    // Assert
    await expect(saving).rejects.toThrow(
      'This page is out of date. Reload it to save the note',
    )
    expect(database.writes).toBe(0)
  })

  test('tells a card of another user from a failure of the database', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: SAVED })
    const refusing = createV1PlanDatabase({
      memory: SAVED,
      writeError: { code: '42501', message: 'violates row-level security' },
    })
    const typed = { note: 'typed', links: [] }

    // Act
    const ofAnotherUser = upsertProjectInfoCore(
      supabase,
      'user-2',
      'card-1',
      typed,
      STARTED_FROM,
    )
    await expect(ofAnotherUser).rejects.toMatchObject({
      message: 'Card not found',
      errorCode: 'CARD_NOT_FOUND',
    })
    expect(Sentry.captureException).not.toHaveBeenCalled()
    const refused = upsertProjectInfoCore(
      refusing.supabase,
      'user-1',
      'card-1',
      typed,
      STARTED_FROM,
    )

    // Assert: the words of the database go to Sentry and not to the user
    await expect(refused).rejects.toThrow('Failed to save project information')
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to save project information',
      }),
      { extra: { code: '42501' } },
    )
  })
})
