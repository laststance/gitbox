import { ROUTES } from '@/lib/constants/routes'

/** `/board` stands for the board list and for every board. */
const PATHS_WITH_SHORTCUTS = [
  '/board',
  ROUTES.INBOX,
  ROUTES.FOCUS,
  ROUTES.COCKPIT,
  ROUTES.VIGIL,
  ROUTES.SETTINGS,
  ROUTES.ACCOUNT,
]

/**
 * Tells whether G B, G S and N work on a page: on those of a signed-in user.
 * On the landing page and in the documents a letter must not lead away.
 *
 * Asked by {@link useNavigationShortcuts} before it listens, and by
 * {@link CommandPalette} and {@link ShortcutsHelp} before they name the keys:
 * both are on every page, and a key that is named has to work.
 *
 * @param pathname - The path of the page, `null` outside of a router.
 * @returns Whether the three shortcuts work there.
 * @example
 * hasNavigationShortcuts('/board/3f78…') // => true
 * hasNavigationShortcuts('/docs/mcp')    // => false
 */
export function hasNavigationShortcuts(pathname: string | null): boolean {
  return PATHS_WITH_SHORTCUTS.some((path) => pathname?.startsWith(path))
}
