/**
 * Unit Tests: setPageSwitch and setOnboardingSwitch
 *
 * A signed-in browser can call these endpoints with anything. Each writes one
 * switch of the caller, or nothing.
 *
 * @see src/lib/actions/user-settings.ts
 */

import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'

import { setOnboardingSwitch, setPageSwitch } from '@/lib/actions/user-settings'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import type { OnboardingPageId } from '@/lib/page-switches/model'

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

const EVERY_ONBOARDING_ON = {
  show_onboarding_inbox: true,
  show_onboarding_focus: true,
  show_onboarding_cockpit: true,
  show_onboarding_vigil: true,
  show_onboarding_boards: true,
}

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
        ...EVERY_ONBOARDING_ON,
        show_onboarding_vigil: false,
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
    data: {
      offPageIds: ['focus', 'favorites'],
      onboardingPageIds: ['inbox', 'focus', 'cockpit', 'boards'],
      at: 2_000,
    },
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

// Value: protects=an onboarding that is finished is stored for its page alone, and the page is not asked for again: that would ask GitHub for every repository; fails_when=another column is sent along, or the action calls refresh(); why_new=new endpoint; seam=the database is a stand-in; no_claim=two tabs that finish at the same moment
test('an onboarding: writes its column alone, and draws no page again', async () => {
  // Arrange
  single.mockResolvedValue({
    data: {
      show_inbox: true,
      show_focus: true,
      show_cockpit: true,
      show_vigil: true,
      show_boards: true,
      show_favorites: true,
      ...EVERY_ONBOARDING_ON,
      show_onboarding_inbox: false,
    },
    error: null,
  })

  // Act
  const result = await setOnboardingSwitch('inbox', false)

  // Assert
  expect(upsert).toHaveBeenCalledExactlyOnceWith(
    { user_id: 'user-1', show_onboarding_inbox: false },
    { onConflict: 'user_id' },
  )
  expect(result).toEqual({
    success: true,
    data: {
      offPageIds: [],
      onboardingPageIds: ['focus', 'cockpit', 'vigil', 'boards'],
      at: 1_000,
    },
  })
  expect(refresh).not.toHaveBeenCalled()
})

// Value: protects=as for the pages: nobody writes another column, and a refused write is told; fails_when=a page without an onboarding is taken, or a failure is told as a success; why_new=new endpoint; seam=as above; no_claim=none beyond protects
test('an onboarding: refuses a page without one, and says when the write is refused', async () => {
  expect(
    await setOnboardingSwitch('favorites' as OnboardingPageId, false),
  ).toEqual({ success: false, error: 'Unknown page' })
  expect(upsert).not.toHaveBeenCalled()

  single.mockResolvedValue({
    data: null,
    error: { message: 'permission denied', code: '42501' },
  })
  expect(await setOnboardingSwitch('inbox', false)).toEqual({
    success: false,
    error: 'The change could not be saved. Try again.',
  })
})
