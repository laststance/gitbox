import {
  SIDEBAR_PAGE_IDS,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'

/** Which pages the user has turned off, and when that was so. */
export interface PageSwitches {
  offPageIds: SidebarPageId[]
  /**
   * Clock of the server in ms: before a read, after a write. Of two answers
   * the later one is right.
   */
  at: number
}

/** The column of `user_settings` that holds the switch of a page. */
export type PageSwitchColumn = `show_${SidebarPageId}`

/** The six columns, as a select names them. */
export const PAGE_SWITCH_COLUMNS =
  'show_inbox, show_focus, show_cockpit, show_vigil, show_boards, show_favorites'

/**
 * Lists the pages a row of `user_settings` turns off. Called by
 * {@link loadPageSwitches} and by the action {@link setPageSwitch}.
 *
 * @param row - The six columns. `null` for a user who has saved nothing yet.
 * @returns The ids, in the order of the sidebar. None without a row.
 * @example
 * readOffPageIds({ ...everyPageOn, show_focus: false }) // => ['focus']
 * readOffPageIds(null)                                  // => []
 */
export function readOffPageIds(
  row: Record<PageSwitchColumn, boolean> | null,
): SidebarPageId[] {
  return row ? SIDEBAR_PAGE_IDS.filter((id) => !row[`show_${id}`]) : []
}
