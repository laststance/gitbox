/**
 * Unit Tests: loadPageSwitches
 *
 * @see src/lib/page-switches/load-page-switches.ts
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, expect, test, vi } from 'vitest'

import { loadPageSwitches } from '@/lib/page-switches/load-page-switches'

type Row = Record<string, boolean>
const { readRow, askedFor } = vi.hoisted(() => ({
  readRow:
    vi.fn<
      () => Promise<{ data: Row | null; error: { message: string } | null }>
    >(),
  askedFor: vi.fn<(column: string, value: string) => void>(),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/auth/require-claims', () => ({
  requireClaims: vi.fn(async () => ({
    supabase: {
      from: () => ({
        select: () => ({
          eq: (column: string, value: string) => {
            askedFor(column, value)
            return { maybeSingle: readRow }
          },
        }),
      }),
    },
    claims: { sub: 'user-1' },
  })),
}))

const EVERY_PAGE_ON = {
  show_inbox: true,
  show_focus: true,
  show_cockpit: true,
  show_vigil: true,
  show_boards: true,
  show_favorites: true,
  show_onboarding_inbox: true,
  show_onboarding_focus: true,
  show_onboarding_cockpit: true,
  show_onboarding_vigil: true,
  show_onboarding_boards: true,
}

const EVERY_ONBOARDING = ['inbox', 'focus', 'cockpit', 'vigil', 'boards']

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: 1_000 })
  return (): void => {
    vi.useRealTimers()
  }
})

// Value: protects=a user who never opened the settings has every page; fails_when=a missing row is read as "off", or as an error; why_new=new read; seam=the database is a stand-in; no_claim=the rights of the table
test('every page is on and offers its onboarding for a user without a row', async () => {
  readRow.mockResolvedValue({ data: null, error: null })

  expect(await loadPageSwitches()).toEqual({
    offPageIds: [],
    onboardingPageIds: EVERY_ONBOARDING,
    at: 1_000,
  })
  expect(Sentry.captureException).not.toHaveBeenCalled()
})

// Value: protects=the pages the user turned off are off, for this user, and the answer is not taken for newer than it is; fails_when=a column is read for another page, the row of another user is asked for, or the time is taken after the read; why_new=new read; seam=as above; no_claim=as above
test('names the pages of the user that are off, with the time before the read', async () => {
  readRow.mockImplementation(async () => {
    vi.setSystemTime(2_000)
    return {
      data: {
        ...EVERY_PAGE_ON,
        show_favorites: false,
        show_focus: false,
        show_onboarding_inbox: false,
      },
      error: null,
    }
  })

  expect(await loadPageSwitches()).toEqual({
    offPageIds: ['focus', 'favorites'],
    onboardingPageIds: ['focus', 'cockpit', 'vigil', 'boards'],
    at: 1_000,
  })
  expect(askedFor).toHaveBeenCalledExactlyOnceWith('user_id', 'user-1')
})

// Value: protects=a database that does not answer takes no page away, and we hear of it; fails_when=the page breaks with the read, or the error is lost; why_new=every page with a sidebar waits for this read; seam=as above; no_claim=none beyond protects
test('every page is on and offers no onboarding when the settings cannot be read, and Sentry has the error', async () => {
  const error = { message: 'canceling statement due to statement timeout' }
  readRow.mockResolvedValue({ data: null, error })

  // The user may have finished them
  expect(await loadPageSwitches()).toEqual({
    offPageIds: [],
    onboardingPageIds: [],
    at: 1_000,
  })
  expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(
    error,
    expect.anything(),
  )
})
