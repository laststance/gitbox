import type { ROUTES } from '@/lib/constants/routes'

/**
 * The address of a page over all boards with the details of one repository
 * open.
 *
 * Called by {@link OverflowMenu} for "Open in Project Cockpit", and by
 * {@link ProjectCockpit} for its way to Repository Inbox.
 *
 * @param route - The page.
 * @param fullName - `owner/name`.
 * @returns The path with `?repo=`.
 * @example
 * toRepositoryHref('/cockpit', 'laststance/gitbox') // => '/cockpit?repo=laststance%2Fgitbox'
 */
export function toRepositoryHref(
  route: typeof ROUTES.INBOX | typeof ROUTES.COCKPIT,
  fullName: string,
): string {
  return `${route}?${new URLSearchParams({ repo: fullName }).toString()}`
}
