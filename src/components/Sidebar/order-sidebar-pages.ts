import {
  SIDEBAR_PAGE_IDS,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'

/**
 * Turns the stored order of the page links into one that holds every page
 * once.
 *
 * What is stored can be from another version: an id nobody knows is left out,
 * and a page that is missing goes behind the one it follows by default. The
 * script before the first paint has a copy of this rule
 * (`src/app/theme-init-script.ts`), and `theme-init-script.test.ts` holds the
 * two together. Called by {@link SidebarPages}.
 *
 * @param stored - `settings.sidebarPageOrder` as it was read. Anything.
 * @returns Every page once. The default order when nothing usable is stored.
 * @example
 * orderSidebarPages(['boards', 'inbox'])
 * // => ['boards', 'favorites', 'inbox', 'focus', 'cockpit', 'vigil']
 * orderSidebarPages(undefined)
 * // => ['inbox', 'focus', 'cockpit', 'vigil', 'boards', 'favorites']
 */
export function orderSidebarPages(stored: unknown): SidebarPageId[] {
  if (!Array.isArray(stored)) return [...SIDEBAR_PAGE_IDS]
  // From the known ids, so that what is kept has their type
  const order = [...new Set<unknown>(stored)].flatMap((id) =>
    SIDEBAR_PAGE_IDS.filter((known) => known === id),
  )
  for (const [index, id] of SIDEBAR_PAGE_IDS.entries()) {
    if (order.includes(id)) continue
    const predecessor = SIDEBAR_PAGE_IDS[index - 1]
    // Every page before this one has its place by now
    const place = predecessor ? order.indexOf(predecessor) + 1 : 0
    order.splice(place, 0, id)
  }
  return order
}
