/**
 * Row Focus
 *
 * Finds rows and their controls in the list of Repository Inbox and in the
 * lanes of Vigil, and cards in that of Project Cockpit. A repository that gets
 * a stage leaves the view, and takes the control that has the keyboard focus
 * with it: the browser then puts the focus on the page itself, and a keyboard
 * user starts again from the top.
 */

import { isHTMLElement } from '@/lib/utils/dom'

/** `data-row-control` of a row's control. The last two are on a card only. */
export type RowControl = 'stage' | 'details' | 'next-action' | 'note'

/**
 * The position of a repository's row in the list, as it is on the page now.
 *
 * @param list - The list element.
 * @param repositoryId - GitHub's id of the repository.
 * @returns The position from 0, or -1 when no row shows it.
 * @example
 * findRowIndex(list, 42) // => 3
 */
export function findRowIndex(
  list: HTMLElement | null,
  repositoryId: number,
): number {
  return listRows(list).findIndex(
    (row) => row.dataset.repositoryId === String(repositoryId),
  )
}

/**
 * The position of the row that holds the keyboard focus. Called by
 * {@link useVigilKeys}, whose keys lead to the row beside it.
 *
 * @param list - The list element.
 * @returns The position from 0, or -1 when the focus is on no row.
 * @example
 * findFocusedRowIndex(list) // => 3
 */
export function findFocusedRowIndex(list: HTMLElement | null): number {
  return listRows(list).findIndex((row) => row.contains(document.activeElement))
}

/**
 * Puts the keyboard focus on a control of the row at a position, or of the
 * last row when the list has become shorter.
 *
 * Called by {@link RepositoryInbox} and {@link ProjectCockpit} after a row has
 * left and when the details panel closes, after "Show more", and by
 * {@link VigilPage} and its keys.
 *
 * @param list - The list element.
 * @param rowIndex - Position of the row, from 0.
 * @param control - Which control of the row.
 * @returns `false` when the list has no row to go to.
 * @example
 * focusRowControl(list, 3, 'stage') // => true
 */
export function focusRowControl(
  list: HTMLElement | null,
  rowIndex: number,
  control: RowControl,
): boolean {
  const rows = listRows(list)
  const row = rows[Math.min(rowIndex, rows.length - 1)]
  const element = row?.querySelector(`[data-row-control="${control}"]`)
  if (!isHTMLElement(element)) return false
  element.focus()
  return true
}

function listRows(list: HTMLElement | null): HTMLElement[] {
  return Array.from(
    list?.querySelectorAll<HTMLElement>('[data-repository-id]') ?? [],
  )
}
