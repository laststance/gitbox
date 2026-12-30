import { toast } from 'sonner'

import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import { signInToGitHubAgain } from '@/lib/utils/handle-github-token-missing'

/** Sonner id of this toast, so a second press on Refresh shows one. */
const GITHUB_SIGN_IN_NEEDED_TOAST_ID = 'github-sign-in-needed'

/**
 * Tells the user that GitHub refuses their token, and leads back in.
 *
 * Exists because the cards can be fine while no refresh works: GitHub revokes
 * a token before its cookie ends, for example after sign-ins on several
 * browsers. Called by {@link BoardPageClient} after a refresh of a card or of
 * the board.
 *
 * @param boardPath - Path of the board, to come back to after the sign-in.
 * @param whatWasRead - What the refresh did before the token was refused.
 *   Left out when it read nothing.
 * @example
 * notifyGitHubSignInNeeded('/board/abc')
 * // => toast "Your GitHub sign-in has expired" with the button "Sign in again"
 */
export function notifyGitHubSignInNeeded(
  boardPath: string,
  whatWasRead?: string,
): void {
  const nextStep = 'Sign in again, then choose Refresh from GitHub once more.'
  toast.error('Your GitHub sign-in has expired', {
    id: GITHUB_SIGN_IN_NEEDED_TOAST_ID,
    description: whatWasRead ? `${whatWasRead} ${nextStep}` : nextStep,
    duration: TOAST_WITH_ACTION_DURATION_MS,
    closeButton: true,
    action: {
      label: 'Sign in again',
      onClick: () => signInToGitHubAgain(boardPath),
    },
  })
}
