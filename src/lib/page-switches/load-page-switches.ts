import * as Sentry from '@sentry/nextjs'
import { cache } from 'react'

import { requireClaims } from '@/lib/auth/require-claims'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'

import {
  PAGE_SWITCH_COLUMNS,
  readPageSwitches,
  type PageSwitches,
} from './model'

/**
 * Reads which pages the user has turned off, and which offer their onboarding.
 *
 * Called by the four layouts with a sidebar, and through {@link isPageOff} by
 * the pages that can be off: `cache()` makes one read of both. Leads to
 * `/login` without a session, as {@link requireClaims} does.
 *
 * @returns The switches. When the settings could not be read no page is off: a
 *   link too many is no harm, a page that is gone is. None offers its onboarding
 *   then, because the user may have finished it. Sentry has the error.
 * @example
 * await loadPageSwitches()
 * // => { offPageIds: ['focus'], onboardingPageIds: ['inbox'], at: 1798628400000 }
 */
export const loadPageSwitches = cache(async (): Promise<PageSwitches> => {
  const { supabase, claims } = await requireClaims()
  // Before the read: a save that ends while it runs is later, and right
  const at = Date.now()
  const { data, error } = await supabase
    .from('user_settings')
    .select(PAGE_SWITCH_COLUMNS)
    .eq('user_id', claims.sub)
    .maybeSingle()

  if (error) {
    Sentry.captureException(error, {
      extra: { context: 'Load page switches', userId: claims.sub },
    })
    return { offPageIds: [], onboardingPageIds: [], at }
  }
  return { ...readPageSwitches(data), at }
})

/**
 * Tells whether the user has turned a page off. Asked by the page itself before
 * it loads anything, because a layout is not drawn again on a navigation.
 *
 * @param pageId - The page that asks.
 * @returns `true` when it shows {@link PageTurnedOff} and nothing else.
 * @example
 * if (await isPageOff('focus')) return <PageTurnedOff pageId="focus" />
 */
export async function isPageOff(pageId: SidebarPageId): Promise<boolean> {
  const { offPageIds } = await loadPageSwitches()
  return offPageIds.includes(pageId)
}
