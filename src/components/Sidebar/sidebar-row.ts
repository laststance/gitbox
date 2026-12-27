import { cn } from '@/lib/utils'

/**
 * The box every row of the sidebar has. The icon begins 24px from the left
 * edge and the text 52px, as the icon rail (64px wide) has the icon in its
 * middle: nothing moves sideways when the sidebar opens. 44px high where a
 * finger is the pointer.
 */
const SIDEBAR_ROW_BOX =
  'flex h-9 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-medium transition-colors pointer-coarse:h-11'

/**
 * Fill of the current row. The text color at 10%, not the accent or the
 * theme color: in the system light theme the accent is the fill of the
 * sidebar itself, and in six dark themes the theme color at 10% cannot be told
 * from it (1.07:1).
 */
const SIDEBAR_ROW_CURRENT = 'bg-sidebar-foreground/10 text-sidebar-foreground'

const SIDEBAR_ROW_AT_REST =
  'text-muted-foreground hover:bg-sidebar-foreground/5 hover:text-sidebar-foreground'

/**
 * Class names of one row of the sidebar: a link, a button or the theme menu.
 *
 * Called by {@link Sidebar} and {@link ThemeToggle}, so all rows have one
 * height, one text size, one corner and one place for the icon and the text.
 *
 * @param isCurrent - The row leads to the page the user is on, or to the page
 *   above it.
 * @returns The class names.
 * @example
 * <Link className={sidebarRowClass(pathname === '/settings')} href="/settings" />
 */
export function sidebarRowClass(isCurrent = false): string {
  return cn(
    SIDEBAR_ROW_BOX,
    isCurrent ? SIDEBAR_ROW_CURRENT : SIDEBAR_ROW_AT_REST,
  )
}
