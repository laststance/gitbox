import { ROUTES } from './routes'

/**
 * The pages the sidebar links to, in the order a user finds who has not moved
 * one. A new page goes behind the one it belongs to: {@link orderSidebarPages}
 * puts it there for a user with an order of their own too.
 */
export const SIDEBAR_PAGE_IDS = [
  'inbox',
  'focus',
  'cockpit',
  'vigil',
  'boards',
  'favorites',
] as const
export type SidebarPageId = (typeof SIDEBAR_PAGE_IDS)[number]

/** Name and address of each page. The icons are in {@link SidebarPages}. */
export const SIDEBAR_PAGES: Record<
  SidebarPageId,
  { label: string; route: string }
> = {
  inbox: { label: 'Repository Inbox', route: ROUTES.INBOX },
  focus: { label: 'Focus Board', route: ROUTES.FOCUS },
  cockpit: { label: 'Project Cockpit', route: ROUTES.COCKPIT },
  vigil: { label: 'Vigil', route: ROUTES.VIGIL },
  boards: { label: 'Boards', route: ROUTES.BOARDS },
  favorites: { label: 'Favorites', route: ROUTES.FAVORITES },
}
