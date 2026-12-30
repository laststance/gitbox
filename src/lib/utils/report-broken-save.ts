import * as Sentry from '@sentry/nextjs'
import { toast } from 'sonner'

import type { ActionResult } from '@/lib/actions/types'
import { PAGE_OUT_OF_DATE_MESSAGE } from '@/lib/constants/stale-page'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'

import { isStalePageAction } from './is-stale-page-action'
import { reloadPage } from './reload-page'

/** The button of a toast about a save nobody knows the end of. */
export const RELOAD_PAGE_ACTION = { label: 'Reload page', onClick: reloadPage }

const DEFAULT_TITLE = 'Failed to save the change'

/**
 * Tells the user that a save had no answer: the request broke off, or this
 * page is older than the server. Called once the old value is back on the
 * page, by {@link usePortfolio}, {@link useV1DoneOffer}, {@link BoardGrid} and
 * {@link readSaveAnswer}.
 *
 * @param error - What the Server Action threw.
 * @param title - First line of the toast.
 * @param action - Name of the Server Action, for Sentry.
 * @example
 * reportBrokenSave(error, 'Failed to mark v1 done', 'writeV1Plan')
 */
export function reportBrokenSave(
  error: unknown,
  title = DEFAULT_TITLE,
  action = 'saveRepositoryPortfolio',
): void {
  Sentry.captureException(error, { tags: { action } })
  if (!navigator.onLine) {
    toast.error(title, {
      description: "You're offline. Try again when the connection is back.",
    })
    return
  }
  toast.error(title, {
    description: isStalePageAction(error)
      ? PAGE_OUT_OF_DATE_MESSAGE
      : 'The connection broke off. Reload the page to see what was saved.',
    duration: TOAST_WITH_ACTION_DURATION_MS,
    action: RELOAD_PAGE_ACTION,
  })
}

/**
 * Waits for the answer of a save whose request can break off.
 *
 * What a transition or `useActionState` throws takes the page away: React
 * hands it to `error.tsx`. So the star, the rename, the delete and the settings
 * of a board ask through here.
 *
 * @param answer - The Server Action that was called.
 * @param title - First line of the toast, as a refusal of this save has it.
 * @param action - Name of the Server Action, for Sentry.
 * @returns The answer, also a refusal. `null` when there was none: the user
 *   knows then.
 * @example
 * const result = await readSaveAnswer(toggleBoardFavorite(id), 'Failed to update favorite', 'toggleBoardFavorite')
 * if (!result?.success) putStarBack()
 */
export async function readSaveAnswer<Answer>(
  answer: Promise<Answer>,
  title: string,
  action: string,
): Promise<Answer | null> {
  try {
    return await answer
  } catch (error) {
    reportBrokenSave(error, title, action)
    return null
  }
}

/**
 * Waits until a text that is edited in place is stored, and tells the user when
 * it is not. For `onSave` of {@link InlineEditableText}, which puts the old text
 * back when it throws.
 *
 * @param answer - The Server Action that was called.
 * @param action - Its name, for Sentry.
 * @returns What the server stored.
 * @throws When the server refused, or the request broke off.
 * @example
 * onSave={async (title) => {
 *   await requireSaved(updateBoardsPageTitle(title), 'updateBoardsPageTitle')
 * }}
 */
export async function requireSaved<Data>(
  answer: Promise<ActionResult<Data>>,
  action: string,
): Promise<Data> {
  const result = await readSaveAnswer(answer, DEFAULT_TITLE, action)
  if (!result) throw new Error('The save had no answer')
  if (!result.success) {
    toast.error(result.error)
    throw new Error(result.error)
  }
  return result.data
}
