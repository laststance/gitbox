/**
 * Unit Tests: what a user reads about a save without an answer
 *
 * @see src/lib/utils/report-broken-save.ts
 */

import * as Sentry from '@sentry/nextjs'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { readSaveAnswer, requireSaved } from '@/lib/utils/report-broken-save'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

/** The error of Next.js for an action that the build on the server lacks. */
const STALE_PAGE = Object.assign(new Error('No such action'), {
  name: 'UnrecognizedActionError',
})
const BROKEN_OFF = new TypeError('Failed to fetch')

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  vi.restoreAllMocks()
})

// Value: protects=the user reads what to do next, which differs: wait, reload to look, or reload and try again; fails_when=the three are told apart no more; why_new=the function serves every change of a board now (issue #490); seam=the browser's own word for offline is set; no_claim=that a browser knows it is offline
test.each([
  {
    name: 'offline: wait',
    isOnline: false,
    error: BROKEN_OFF,
    description: "You're offline. Try again when the connection is back.",
    hasReload: false,
  },
  {
    name: 'a connection that broke off: look at what was saved',
    isOnline: true,
    error: BROKEN_OFF,
    description:
      'The connection broke off. Reload the page to see what was saved.',
    hasReload: true,
  },
  {
    name: 'a page of an older build: reload and try again',
    isOnline: true,
    error: STALE_PAGE,
    description: 'This page is out of date. Reload the page and try again.',
    hasReload: true,
  },
])('$name', async ({ isOnline, error, description, hasReload }) => {
  // Arrange
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline)

  // Act
  const answer = await readSaveAnswer(
    Promise.reject(error),
    'Failed to rename board',
    'renameBoardAction',
  )

  // Assert
  expect(answer).toBeNull()
  expect(toast.error).toHaveBeenCalledTimes(1)
  const [title, options] = vi.mocked(toast.error).mock.lastCall ?? []
  expect(title).toBe('Failed to rename board')
  expect(options?.description).toBe(description)
  expect(Boolean(options?.action)).toBe(hasReload)
  expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(error, {
    tags: { action: 'renameBoardAction' },
  })
})

// Value: protects=a text that is edited in place shows what is stored: the server can have changed it; fails_when=the caller gets the answer without what is in it; why_new=as above; seam=none; no_claim=what InlineEditableText does with a throw
test('a text that was saved comes back as the server stored it', async () => {
  const stored = await requireSaved(
    Promise.resolve({ success: true, data: { name: 'Work' } }),
    'renameBoardDirect',
  )

  expect(stored).toEqual({ name: 'Work' })
  expect(toast.error).not.toHaveBeenCalled()
})
