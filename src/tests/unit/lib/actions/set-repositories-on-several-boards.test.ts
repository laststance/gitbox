/**
 * Unit Tests: setRepositoriesOnSeveralBoards
 *
 * A signed-in browser can call this endpoint with anything. It stores yes or no
 * for the caller, or nothing.
 *
 * @see src/lib/actions/user-settings.ts
 */

import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'

import { setRepositoriesOnSeveralBoards } from '@/lib/actions/user-settings'

const { upsert } = vi.hoisted(() => ({
  upsert:
    vi.fn<
      (row: object, options: object) => Promise<{ error: object | null }>
    >(),
}))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(async () => ({
    supabase: { from: () => ({ upsert }) },
    claims: { sub: 'user-1' },
  })),
}))
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

beforeEach(() => {
  vi.clearAllMocks()
  upsert.mockResolvedValue({ error: null })
})

// Value: protects=the choice is stored for the caller, beside the other settings and not over them; fails_when=another column is sent along, or the answer is not what was stored; why_new=new endpoint; seam=the database is a stand-in; no_claim=what an add makes of it
test('writes this one column for the caller', async () => {
  expect(await setRepositoriesOnSeveralBoards(true)).toEqual({
    success: true,
    data: { isAllowed: true, at: expect.any(Number) },
  })
  expect(upsert).toHaveBeenCalledExactlyOnceWith(
    { user_id: 'user-1', allow_repository_on_several_boards: true },
    { onConflict: 'user_id' },
  )
  expect(refresh).toHaveBeenCalledOnce()
})

// Value: protects=nothing but yes or no is stored, and a refused write is told; fails_when=a text counts as yes, or a failure as a success; why_new=new endpoint; seam=as above; no_claim=none beyond protects
test('refuses what is no boolean, and says when the write is refused', async () => {
  expect(
    await setRepositoriesOnSeveralBoards('true' as unknown as boolean),
  ).toEqual({ success: false, error: 'Invalid setting' })
  expect(upsert).not.toHaveBeenCalled()

  upsert.mockResolvedValue({ error: { code: '42501', message: 'denied' } })
  expect(await setRepositoriesOnSeveralBoards(true)).toEqual({
    success: false,
    error: 'The change could not be saved. Try again.',
  })
  expect(refresh).not.toHaveBeenCalled()
})
