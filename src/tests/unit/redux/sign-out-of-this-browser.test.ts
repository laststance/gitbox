/**
 * Unit Tests: Sign Out and Delete Account, when they worked and when not
 *
 * Both actions end in a redirect, which reaches the browser as a rejected
 * promise, as a failure does.
 *
 * @see src/lib/redux/sign-out-of-this-browser.ts
 */

import { redirect } from 'next/navigation'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { signOut } from '@/lib/actions/auth'
import { signOutOfThisBrowser } from '@/lib/redux/sign-out-of-this-browser'

vi.mock('@/lib/actions/auth', () => ({ signOut: vi.fn() }))
vi.mock('@/lib/redux/forget-account-on-this-browser', () => ({
  forgetAccountOnThisBrowser: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
// The real error of a redirect: src/tests/setup.ts replaces the module
vi.unmock('next/navigation')

const store = { dispatch: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
})

// Value: protects=who leaves a shared computer knows that they are still signed in; fails_when=a failure is thrown away, as it was; why_new=issue #491; seam=the action is a stand-in; no_claim=that the session has ended after a success
test('a sign-out that broke off is told, and nothing is thrown at the page', async () => {
  // Arrange
  vi.mocked(signOut).mockRejectedValue(new TypeError('Failed to fetch'))

  // Act
  await signOutOfThisBrowser(store)

  // Assert
  expect(toast.error).toHaveBeenCalledExactlyOnceWith('Failed to sign out', {
    description: 'You may still be signed in. Try again.',
  })
})

// Value: protects=a sign-out that worked leads away without a message; fails_when=its redirect is taken for a failure; why_new=as above, Delete Account did that; seam=as above; no_claim=what the router does with the redirect
test('the redirect of a sign-out that worked is handed on', async () => {
  // Arrange
  vi.mocked(signOut).mockImplementation(async () => redirect('/'))

  // Act and assert
  await expect(signOutOfThisBrowser(store)).rejects.toThrow('NEXT_REDIRECT')
  expect(toast.error).not.toHaveBeenCalled()
})
