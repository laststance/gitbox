/**
 * The saves of the portfolio pages that the server has not answered yet.
 *
 * They belong to the document, not to a page: a save goes on when the user
 * opens another page of GitBox. When the document goes, by a reload, a closed
 * tab or another site, those that still wait to be sent go with it.
 */

import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'

import { settleWithin, type RequestOutcome } from './settle-within'

const openSaves = new Set<Promise<unknown>>()

function askBeforeLeaving(event: BeforeUnloadEvent): void {
  event.preventDefault()
}

/**
 * Waits for the answer to a save, for 15 seconds at most. Until then the
 * browser asks the user before it closes or leaves the document.
 *
 * After 15 seconds it asks no more: the user is told then that nobody knows
 * how the save ended, and is offered to load the page again. Called by
 * {@link usePortfolio} and {@link warnWhenOverdue}, so by every save of these
 * pages.
 *
 * @param answer - The answer to the save, also of one that waits to be sent.
 * @returns How it ended, as {@link settleWithin} says it. Never rejects.
 * @example
 * await settleSave(saveRepositoryPortfolio([1], { stage: 'Active' }))
 * // => { status: 'answered', answer: { success: true, data: … } }
 */
export async function settleSave<Answer>(
  answer: Promise<Answer>,
): Promise<RequestOutcome<Answer>> {
  const save = settleWithin(answer, SERVER_ANSWER_TIME_LIMIT_MS)
  openSaves.add(save)
  // The same function again adds no second listener
  window.addEventListener('beforeunload', askBeforeLeaving)
  const outcome = await save
  openSaves.delete(save)
  // Only while it is needed: a page with this listener can be left out of the
  // pages a browser keeps for Back
  if (openSaves.size === 0) {
    window.removeEventListener('beforeunload', askBeforeLeaving)
  }
  return outcome
}

/**
 * Resolves once no save is open. For a page that leaves the document by
 * itself: the user did nothing the browser could ask about. Called by
 * {@link SilentTokenRefresh} and {@link useRepositoryCatalog}, before they
 * leave for GitHub.
 *
 * @example
 * await waitForOpenSaves()
 * window.location.replace('/api/auth/github/refresh?next=%2Ffocus')
 */
export async function waitForOpenSaves(): Promise<void> {
  // Again, because "Undo" in a toast can start another one meanwhile
  while (openSaves.size > 0) await Promise.all(openSaves)
}
