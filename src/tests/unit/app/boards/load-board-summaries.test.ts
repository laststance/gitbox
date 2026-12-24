/**
 * Unit Tests: loadBoardSummaries()
 *
 * The counts stand beside the boards. When they cannot be read, the list of
 * boards must still open. That the two queries work against the database is
 * tested in `e2e/logged-in/board-surfaces.spec.ts`.
 *
 * @see src/app/boards/load-board-summaries.ts
 */

import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { loadBoardSummaries } from '@/app/boards/load-board-summaries'
import type { Database } from '@/lib/supabase/types'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

describe('loadBoardSummaries()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('gives no summaries, and reports why, when the database refuses', async () => {
    // Arrange
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: async () => ({ data: null, error: { message: 'timeout' } }),
    }
    const supabase = {
      from: () => query,
    } as unknown as SupabaseClient<Database>

    // Act
    const summaries = await loadBoardSummaries(supabase, 'user-1')

    // Assert
    expect(summaries).toEqual({})
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  // Value: protects=the list of boards opens although the counts do not come; fails_when=the pages wait for the two reads without an end; why_new=a refusal ends the wait by itself, silence does not; seam=the database is a stand-in and the clock is moved by hand; no_claim=the query for the boards, which has no limit of its own
  test('gives no summaries after three seconds when the database does not answer', async () => {
    // Arrange
    vi.useFakeTimers()
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: async () => new Promise<never>(() => {}),
    }
    const supabase = {
      from: () => query,
    } as unknown as SupabaseClient<Database>

    // Act
    const summaries = loadBoardSummaries(supabase, 'user-1')
    await vi.advanceTimersByTimeAsync(3_000)

    // Assert
    await expect(summaries).resolves.toEqual({})
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })
})
