/**
 * Component Tests: what Delete Account says at its end
 *
 * The dialog itself is in `e2e/logged-in/account-deletion.spec.ts`, which
 * deletes nobody.
 *
 * @see src/components/Modals/DeleteAccountDialog.tsx
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
import { redirect } from 'next/navigation'
import { Component, type ReactNode } from 'react'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { DeleteAccountDialog } from '@/components/Modals/DeleteAccountDialog'
import { deleteAccount } from '@/lib/actions/auth'

vi.mock('@/lib/actions/auth', () => ({ deleteAccount: vi.fn() }))
vi.mock('@/lib/redux/forget-account-on-this-browser', () => ({
  forgetAccountOnThisBrowser: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
// The real error of a redirect: src/tests/setup.ts replaces the module
vi.unmock('next/navigation')

/** Stands in for the router of Next.js, which takes a redirect here. */
class Router extends Component<
  { children: ReactNode },
  { message: string | null }
> {
  override state = { message: null }
  static getDerivedStateFromError(error: Error): { message: string } {
    return { message: error.message }
  }
  override render(): ReactNode {
    return this.state.message ?? this.props.children
  }
}

/** Types the word and presses the button. */
async function deleteTheAccount(): Promise<void> {
  render(
    <Router>
      <DeleteAccountDialog isOpen onClose={vi.fn()} />
    </Router>,
  )
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'DELETE' } })
  await act(async () =>
    fireEvent.click(
      screen.getByRole('button', { name: /delete (my )?account/i }),
    ),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  // React writes what a boundary took into the console
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

// Value: protects=who deleted their account is not told that it failed; fails_when=the redirect of the success is caught as an error; why_new=seen on 2026-12-31 (issue #491) as "Failed to delete account, NEXT_REDIRECT"; seam=the action and the router are stand-ins; no_claim=that the account is gone
test('a deletion that worked hands its redirect to the router and says nothing', async () => {
  vi.mocked(deleteAccount).mockImplementation(async () => redirect('/'))

  await deleteTheAccount()

  expect(screen.getByText('NEXT_REDIRECT')).toBeVisible()
  expect(toast.error).not.toHaveBeenCalled()
})

// Value: protects=who still has an account is told so; fails_when=the rethrow takes every error; why_new=as above; seam=as above; no_claim=none beyond protects
test('a deletion that failed says so, and the dialog stays', async () => {
  vi.mocked(deleteAccount).mockRejectedValue(new Error('Not authenticated'))

  await deleteTheAccount()

  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'Failed to delete account',
    { description: 'Not authenticated' },
  )
  expect(screen.getByRole('alertdialog')).toBeVisible()
})
