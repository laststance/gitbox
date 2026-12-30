/**
 * Unit Tests: setPageSwitch
 *
 * A signed-in browser can call this endpoint with anything. It turns one page
 * of the caller on or off, or does nothing.
 *
 * @see src/lib/actions/user-settings.ts
 */

import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'

import { setPageSwitch } from '@/lib/actions/user-settings'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'

const { upsert, single } = vi.hoisted(() => ({
  upsert: vi.fn<(row: object, options: object) => void>(),
  single: vi.fn<() => Promise<{ data: object | null; error: object | null }>>(),
}))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/auth/get-cached-claims', () => ({
  getCachedClaims: vi.fn(async () => ({
    supabase: {
      from: () => ({
        upsert: (row: object, options: object) => {
          upsert(row, options)
          return { select: () => ({ single }) }
        },
      }),
    },
    claims: { sub: 'user-1' },
  })),
}))
vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: 1_000 })
  return (): void => {
    vi.useRealTimers()
  }
})

// Value: protects=two tabs that turn off two pages do not undo each other: a save writes its own page alone and answers with all; fails_when=the other columns are sent along, or the answer is what the browser believed; why_new=new endpoint; seam=the database is a stand-in; no_claim=the two tabs themselves, see page-switches.spec.ts
test('writes the column of the page alone, and answers with every page that is off', async () => {
  // Arrange: another tab has turned Favorites off
  single.mockImplementation(async () => {
    vi.setSystemTime(2_000)
    return {
      data: {
        show_inbox: true,
        show_focus: false,
        show_cockpit: true,
        show_vigil: true,
        show_boards: true,
        show_favorites: false,
      },
      error: null,
    }
  })

  // Act
  const result = await setPageSwitch('focus', false)

  // Assert
  expect(upsert).toHaveBeenCalledExactlyOnceWith(
    { user_id: 'user-1', show_focus: false },
    { onConflict: 'user_id' },
  )
  expect(result).toEqual({
    success: true,
    // The time after the write: a read that began before it is older
    data: { offPageIds: ['focus', 'favorites'], at: 2_000 },
  })
  expect(refresh).toHaveBeenCalledOnce()
})

// Value: protects=nobody writes another column of the row through this endpoint; fails_when=the name of the column is made of what the browser sent; why_new=new endpoint; seam=as above; no_claim=none beyond protects
test.each([
  ['a page nobody knows', 'calendar', false],
  ['the name of a column', 'show_focus', false],
  ['no boolean', 'focus', 'false'],
])('refuses %s and writes nothing', async (_name, pageId, isOn) => {
  const result = await setPageSwitch(pageId as SidebarPageId, isOn as boolean)

  expect(result.success).toBe(false)
  expect(upsert).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})

// Value: protects=the switch goes back when nothing was saved; fails_when=a refused write is told as a success, or the page is drawn again for it; why_new=new endpoint; seam=as above; no_claim=the switch, see PageSwitchList.test.tsx
test('says so when the database refuses the write', async () => {
  single.mockResolvedValue({
    data: null,
    error: { message: 'permission denied', code: '42501' },
  })

  expect(await setPageSwitch('focus', false)).toEqual({
    success: false,
    error: 'The change could not be saved. Try again.',
  })
  expect(refresh).not.toHaveBeenCalled()
})
