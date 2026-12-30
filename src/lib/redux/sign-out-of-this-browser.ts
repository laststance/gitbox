import * as Sentry from '@sentry/nextjs'
import { unstable_rethrow } from 'next/navigation'
import { toast } from 'sonner'

import { signOut } from '@/lib/actions/auth'

import { forgetAccountOnThisBrowser } from './forget-account-on-this-browser'

/**
 * Signs the user out, and tells them when that failed: somebody else at this
 * computer would go on as them.
 *
 * Called by Sign Out in the sidebar, in the command palette and on `/account`.
 *
 * @param store - The store whose slices are persisted.
 * @throws The redirect to the landing page, for the router.
 * @example
 * onClick={() => void signOutOfThisBrowser(store)}
 */
export async function signOutOfThisBrowser(
  store: Parameters<typeof forgetAccountOnThisBrowser>[0],
): Promise<void> {
  // The write lands before the redirect, which would cancel a save still waiting
  await forgetAccountOnThisBrowser(store)
  try {
    await signOut()
  } catch (error) {
    // An action that redirects rejects its promise too, when it worked
    unstable_rethrow(error)
    Sentry.captureException(error, { tags: { action: 'signOut' } })
    toast.error('Failed to sign out', {
      description: 'You may still be signed in. Try again.',
    })
  }
}
