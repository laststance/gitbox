import {
  SIDEBAR_PAGE_IDS,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'

/** The pages with an onboarding, in the order of the sidebar. */
export const ONBOARDING_PAGE_IDS = [
  'inbox',
  'focus',
  'cockpit',
  'vigil',
  'boards',
] as const satisfies readonly SidebarPageId[]
export type OnboardingPageId = (typeof ONBOARDING_PAGE_IDS)[number]

/** What the user has chosen for the pages, and when that was so. */
export interface PageSwitches {
  /** The pages the user has turned off. */
  offPageIds: SidebarPageId[]
  /** The pages that offer their onboarding. */
  onboardingPageIds: OnboardingPageId[]
  /**
   * Clock of the server in ms: before a read, after a write. Of two answers
   * the later one is right.
   */
  at: number
}

/** The column of `user_settings` that holds the switch of a page. */
export type PageSwitchColumn = `show_${SidebarPageId}`

/** The column that says whether a page offers its onboarding. */
export type OnboardingColumn = `show_onboarding_${OnboardingPageId}`

/** The eleven columns, as a select names them. */
export const PAGE_SWITCH_COLUMNS =
  'show_inbox, show_focus, show_cockpit, show_vigil, show_boards, show_favorites, show_onboarding_inbox, show_onboarding_focus, show_onboarding_cockpit, show_onboarding_vigil, show_onboarding_boards'

/**
 * Reads the switches of a row of `user_settings`. Called by
 * {@link loadPageSwitches} and by the actions {@link setPageSwitch} and
 * {@link setOnboardingSwitch}.
 *
 * @param row - The columns. `null` for a user who has saved nothing yet.
 * @returns The pages that are off and those that offer their onboarding, in the
 *   order of the sidebar. Without a row none is off, and all offer it.
 * @example
 * readPageSwitches({ ...everythingOn, show_focus: false }).offPageIds // => ['focus']
 * readPageSwitches(null).offPageIds                                   // => []
 */
export function readPageSwitches(
  row: Record<PageSwitchColumn | OnboardingColumn, boolean> | null,
): Omit<PageSwitches, 'at'> {
  return {
    offPageIds: row ? SIDEBAR_PAGE_IDS.filter((id) => !row[`show_${id}`]) : [],
    onboardingPageIds: ONBOARDING_PAGE_IDS.filter(
      (id) => !row || row[`show_onboarding_${id}`],
    ),
  }
}
