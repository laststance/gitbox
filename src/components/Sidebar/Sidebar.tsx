'use client'

import {
  Crosshair,
  Eye,
  Gauge,
  Inbox,
  LayoutDashboard,
  Star,
  Settings,
  Keyboard,
  Plug,
  Search,
  ExternalLink,
  User,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type React from 'react'
import { memo, useEffect, useRef } from 'react'

import { GithubIcon } from '@/components/icons/GithubIcon'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useSidebar } from '@/hooks/use-sidebar'
import { signOut } from '@/lib/actions/auth'
import { ROUTES } from '@/lib/constants/routes'
import { openCommandPalette, openShortcutsHelp } from '@/lib/events'
import { forgetAccountOnThisBrowser } from '@/lib/redux/forget-account-on-this-browser'
import { store } from '@/lib/redux/store'
import { cn } from '@/lib/utils'

import { sidebarRowClass } from './sidebar-row'

const ICON_SEARCH = <Search className="h-4 w-4 shrink-0" />
const ICON_INBOX = <Inbox className="h-4 w-4 shrink-0" />
const ICON_FOCUS = <Crosshair className="h-4 w-4 shrink-0" />
const ICON_COCKPIT = <Gauge className="h-4 w-4 shrink-0" />
const ICON_VIGIL = <Eye className="h-4 w-4 shrink-0" />
const ICON_BOARDS = <LayoutDashboard className="h-4 w-4 shrink-0" />
const ICON_STAR = <Star className="h-4 w-4 shrink-0" />
const ICON_SETTINGS = <Settings className="h-4 w-4 shrink-0" />
const ICON_KEYBOARD = <Keyboard className="h-4 w-4 shrink-0" />
const ICON_PLUG = <Plug className="h-4 w-4 shrink-0" />
const ICON_SIGN_OUT = <LogOut className="h-4 w-4 shrink-0" />

/**
 * How a row stands to the page the user is on, as `aria-current` says it:
 * `page` leads to that page, `true` to the page above it.
 */
type CurrentRow = 'page' | 'true' | undefined

/**
 * Where the user is, for the row "Boards".
 * @param pathname - Path of the page.
 * @returns `page` on the list of boards, `true` on a board and on the page
 *   that creates one, which have no row of their own.
 * @example
 * findCurrentBoardsRow('/board/8f0e…') // => 'true'
 * findCurrentBoardsRow('/boards/favorites') // => undefined, it has its own row
 */
function findCurrentBoardsRow(pathname: string): CurrentRow {
  if (pathname === ROUTES.BOARDS) return 'page'
  return pathname.startsWith('/board/') || pathname === ROUTES.BOARDS_NEW
    ? 'true'
    : undefined
}

interface RailTooltipProps {
  /** The rail shows the icon alone; the open sidebar needs no tooltip. */
  isRail: boolean
  label: string
  children: React.ReactElement
}

/** Names a row of the icon rail under the pointer or the keyboard. */
const RailTooltip = memo(function RailTooltip({
  isRail,
  label,
  children,
}: RailTooltipProps) {
  if (!isRail) return children
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
})

interface NavItemProps {
  href: string
  icon: React.ReactNode
  label: string
  current: CurrentRow
  isRail: boolean
  /** Called when the link is chosen, before the page changes. */
  onNavigate: () => void
  /** For a page without this sidebar: the page the user is on stays open. */
  opensNewTab?: boolean
}

/** A row of the sidebar that leads to a page. */
const NavItem = memo(function NavItem({
  href,
  icon,
  label,
  current,
  isRail,
  onNavigate,
  opensNewTab = false,
}: NavItemProps) {
  // The rail shows the icon alone: the name the label gave is kept. A new
  // tab is announced, the arrow beside the label is not read out.
  const nameInRail = isRail ? label : undefined
  const accessibleName = opensNewTab
    ? `${label} (opens in a new tab)`
    : nameInRail

  return (
    <RailTooltip isRail={isRail} label={label}>
      <Link
        href={href}
        className={sidebarRowClass(current !== undefined)}
        onClick={onNavigate}
        target={opensNewTab ? '_blank' : undefined}
        aria-label={accessibleName}
        // Color alone marks the page the user is on
        aria-current={current}
      >
        {icon}
        {!isRail && <span>{label}</span>}
        {!isRail && opensNewTab && (
          <ExternalLink className="ml-auto h-3 w-3" aria-hidden="true" />
        )}
      </Link>
    </RailTooltip>
  )
})

interface NavButtonProps {
  icon: React.ReactNode
  label: string
  onClick: () => void
  isRail: boolean
  /** Keys that do the same: as the row shows them, and as ARIA names them. */
  shortcut?: { hint: string; ariaKeys: string }
  /** The button element, so the keyboard focus can be put on it. */
  ref?: React.Ref<HTMLButtonElement>
}

/** Keys of the row "Search". The palette takes either, on every system. */
const SEARCH_SHORTCUT = { hint: '⌘K', ariaKeys: 'Meta+K Control+K' }

/** A row of the sidebar that does something: Search, Shortcuts, Sign Out. */
const NavButton = memo(function NavButton({
  icon,
  label,
  onClick,
  isRail,
  shortcut,
  ref,
}: NavButtonProps) {
  return (
    <RailTooltip isRail={isRail} label={label}>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        className={sidebarRowClass()}
        aria-label={isRail ? label : undefined}
        aria-keyshortcuts={shortcut?.ariaKeys}
      >
        {icon}
        {!isRail && <span>{label}</span>}
        {/* Not on a touch screen, which has no such keys. Not read out: the
            row is named "Search", and aria-keyshortcuts names the keys */}
        {!isRail && shortcut && (
          <kbd
            aria-hidden="true"
            className="ml-auto font-sans text-xs font-normal pointer-coarse:hidden"
          >
            {shortcut.hint}
          </kbd>
        )}
      </button>
    </RailTooltip>
  )
})

interface SidebarToggleButtonProps {
  isCollapsed: boolean
  onToggle: () => void
  /** The button element, so the keyboard focus can be put on it. */
  ref?: React.Ref<HTMLButtonElement>
}

/**
 * Toggle button for sidebar collapse/expand
 */
const SidebarToggleButton = memo(function SidebarToggleButton({
  isCollapsed,
  onToggle,
  ref,
}: SidebarToggleButtonProps) {
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          variant="ghost"
          size="icon"
          onClick={onToggle}
          // pointer-coarse: on a touch screen this button is the way to the
          // labels, so it gets a finger-sized target. Under the pointer it
          // has the fill of a row: the accent of the ghost button is the
          // sidebar's own color in the system light theme
          className="hover:bg-sidebar-foreground/5 hover:text-sidebar-foreground h-8 w-8 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      </TooltipContent>
    </Tooltip>
  )
})

interface SidebarProps {
  userName?: string
  userAvatar?: string
}

/**
 * Sidebar Component
 *
 * A collapsible navigation sidebar for authenticated users.
 * - GitBox logo, a link to the boards
 * - Search, which opens the command palette: it finds a repository on any board
 * - Repository Inbox, Focus Board, Project Cockpit, Vigil, Boards and Favorites
 * - Settings and Shortcuts
 * - MCP Server guide, in a new tab: that page has no sidebar to come back by
 * - Theme toggle
 * - The account and Sign Out
 * - Every row looks alike ({@link sidebarRowClass}). The one the user is on is
 *   marked: a board marks Boards, the account page marks the account
 * - Collapse/expand toggle with state persistence via Redux
 * - Below 768px the icon rail: the open sidebar (256px) leaves a phone 119px
 *   for the page. The toggle opens it over the page there, with its labels,
 *   until a link, the page behind it or Escape closes it. A touch screen
 *   shows no tooltip, so that is where the icons get their names. While it
 *   lies over the page, the page is out of reach as it is under a dialog.
 */
export const Sidebar = memo(function Sidebar({
  userName = 'User',
  userAvatar,
}: SidebarProps) {
  const pathname = usePathname()
  const { isCollapsed, isOverPage, toggle, closeOverPage, mounted } =
    useSidebar()
  // The row "Search", which gets the focus back when the palette is dismissed.
  // The rail and the open sidebar each mount a button of their own for it.
  const searchRowRef = useRef<HTMLButtonElement>(null)
  // The toggle button, one element for both layouts
  const toggleButtonRef = useRef<HTMLButtonElement>(null)
  // The sidebar's place in the row of the page: what stands beside it there
  // is the page
  const placeRef = useRef<HTMLDivElement>(null)

  // While the sidebar lies over the page, the page is out of reach: the
  // keyboard and a screen reader stay in the sidebar, and Escape closes it
  // wherever the focus is
  useEffect(() => {
    const place = placeRef.current
    if (!isOverPage || !place?.parentElement) return

    const pageParts = Array.from(place.parentElement.children).filter(
      (element) => element !== place && !element.hasAttribute('inert'),
    )
    pageParts.forEach((pagePart) => pagePart.setAttribute('inert', ''))

    const handleKeyDown = (event: KeyboardEvent): void => {
      // ⌘K does here what the row "Search" does. Left to the palette, the
      // sidebar would stay open and keep the page, and with it the card that
      // was searched, out of reach
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault()
        event.stopPropagation()
        closeOverPage()
        openCommandPalette(() => searchRowRef.current)
        return
      }
      if (event.key !== 'Escape') return
      // A menu of the sidebar (the theme list) is drawn outside of it and
      // closes itself on Escape: that key press is not for the sidebar
      const isInAnotherLayer =
        event.target instanceof Node &&
        event.target !== document.body &&
        !place.contains(event.target)
      if (isInAnotherLayer) return
      closeOverPage()
      toggleButtonRef.current?.focus()
    }
    document.addEventListener('keydown', handleKeyDown)

    return (): void => {
      pageParts.forEach((pagePart) => pagePart.removeAttribute('inert'))
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOverPage, closeOverPage])

  const handleSignOut = async (): Promise<void> => {
    // The write lands before the redirect, which would cancel a save still waiting
    await forgetAccountOnThisBrowser(store)
    await signOut()
  }

  const handleOpenSearch = (): void => {
    closeOverPage()
    openCommandPalette(() => searchRowRef.current)
  }

  const handleOpenShortcuts = (): void => {
    closeOverPage()
    openShortcutsHelp()
  }

  const isOnAccount = pathname === ROUTES.ACCOUNT
  const markPage = (route: string): CurrentRow =>
    pathname === route ? 'page' : undefined

  // The icon rail. SSR always renders the expanded sidebar, for stable
  // hydration; the client applies the stored state once it has mounted.
  const isRail = mounted && isCollapsed
  // The toggle stands in a row of its own under the logo: as the rail, and
  // in the sidebar that lies over the page, so the button is still under the
  // finger that opened the sidebar and a second press closes it
  const hasToggleRow = isRail || isOverPage

  // Determine sidebar width class
  // max-md: the rail's width from the first paint on a phone, before the
  // client has swapped the labels for icons. Not while it is open over the
  // page: then it has its full width.
  const sidebarWidth = cn(
    isRail ? 'w-16' : 'w-64',
    !isOverPage && 'max-md:w-16',
  )

  return (
    <TooltipProvider>
      {/* The sidebar's place in the row of the page. From 768px it is the
          sidebar itself (md:contents). Below, the sidebar is fixed to the
          left edge and this keeps the 64px of the rail: the page starts
          beside the rail and does not move when the sidebar opens over it */}
      <div
        ref={placeRef}
        data-testid="sidebar-place"
        className="max-md:w-16 max-md:shrink-0 md:contents"
      >
        {/* The page behind the opened sidebar: pressing it closes the sidebar */}
        {isOverPage && (
          <div
            data-testid="sidebar-backdrop"
            aria-hidden="true"
            onClick={closeOverPage}
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
          />
        )}
        <aside
          suppressHydrationWarning
          className={cn(
            'border-sidebar-border bg-sidebar text-sidebar-foreground flex h-screen flex-col border-r',
            // The width is animated: what does not fit yet is cut off at the
            // edge, and no label wraps onto a second line on the way
            'overflow-hidden whitespace-nowrap',
            // Below 768px over the page, not beside it: as the rail it covers
            // its place, opened it covers the left of the page. h-auto: its
            // height is what lies between top and bottom of the screen that
            // is in view. 100vh is more than that while a phone shows its
            // browser bars, and the account link and Sign Out were below it.
            'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:h-auto',
            isOverPage ? 'max-md:z-50 max-md:shadow-xl' : 'max-md:z-30',
            'transition-[width] duration-300 ease-out md:transition-none',
            sidebarWidth,
          )}
        >
          {/* Logo + Toggle. The toggle is one element in every layout, at
              the same place in this block each time, so React keeps it and
              the keyboard focus stays on it when the sidebar collapses or
              expands. With a row of its own the block is a column: the logo,
              a divider, and the button in a cell as wide as the rail. Logo
              and button are then at the same place in the rail and in the
              sidebar that opens over the page: nothing jumps while the width
              grows, and the button never leaves the part that is in view.
              From 768px the expanded sidebar has the button beside the name. */}
          <div
            suppressHydrationWarning
            className={cn(
              'border-sidebar-border flex border-b pt-4',
              hasToggleRow
                ? 'flex-col items-start pb-2'
                : 'items-center justify-between pr-3 pb-4',
            )}
          >
            {/* The logo begins 20px from the edge: that is the middle of the
                rail's 64px, name or no name, and puts the name where the
                texts of the rows begin. leading-6: the name is as high as
                the logo, so the row of the button does not move down when
                the name appears. after: a target larger than the 24px. */}
            <Link
              href={ROUTES.BOARDS}
              onClick={closeOverPage}
              className="relative ml-5 flex items-center gap-2 rounded-sm after:absolute after:-inset-2"
              aria-label={isRail ? 'GitBox' : undefined}
            >
              <GithubIcon
                className="text-link h-6 w-6 shrink-0"
                aria-hidden="true"
              />
              {!isRail && (
                <span
                  className={cn(
                    'text-lg font-semibold',
                    hasToggleRow && 'leading-6',
                  )}
                >
                  GitBox
                </span>
              )}
            </Link>
            {mounted && (
              <div
                className={cn(
                  hasToggleRow &&
                    'border-sidebar-border mt-4 self-stretch border-t pt-2',
                )}
              >
                <div className={cn(hasToggleRow && 'flex w-16 justify-center')}>
                  <SidebarToggleButton
                    ref={toggleButtonRef}
                    isCollapsed={isCollapsed}
                    onToggle={toggle}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Navigation. The same padding as the rail and open: the icons stay
              where they are */}
          <nav
            suppressHydrationWarning
            className="flex-1 overflow-x-hidden overflow-y-auto px-3 py-3"
          >
            <div className="space-y-0.5">
              <NavButton
                ref={searchRowRef}
                icon={ICON_SEARCH}
                label="Search"
                onClick={handleOpenSearch}
                isRail={isRail}
                shortcut={SEARCH_SHORTCUT}
              />
              <NavItem
                href={ROUTES.INBOX}
                icon={ICON_INBOX}
                label="Repository Inbox"
                current={markPage(ROUTES.INBOX)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavItem
                href={ROUTES.FOCUS}
                icon={ICON_FOCUS}
                label="Focus Board"
                current={markPage(ROUTES.FOCUS)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavItem
                href={ROUTES.COCKPIT}
                icon={ICON_COCKPIT}
                label="Project Cockpit"
                current={markPage(ROUTES.COCKPIT)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavItem
                href={ROUTES.VIGIL}
                icon={ICON_VIGIL}
                label="Vigil"
                current={markPage(ROUTES.VIGIL)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavItem
                href={ROUTES.BOARDS}
                icon={ICON_BOARDS}
                label="Boards"
                current={findCurrentBoardsRow(pathname)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavItem
                href={ROUTES.FAVORITES}
                icon={ICON_STAR}
                label="Favorites"
                current={markPage(ROUTES.FAVORITES)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
            </div>

            <div className="border-sidebar-border my-3 border-t" />

            <div className="space-y-0.5">
              <NavItem
                href={ROUTES.SETTINGS}
                icon={ICON_SETTINGS}
                label="Settings"
                current={markPage(ROUTES.SETTINGS)}
                isRail={isRail}
                onNavigate={closeOverPage}
              />
              <NavButton
                icon={ICON_KEYBOARD}
                label="Shortcuts"
                onClick={handleOpenShortcuts}
                isRail={isRail}
              />
              <NavItem
                href={ROUTES.DOCS_MCP}
                icon={ICON_PLUG}
                label="MCP Server"
                current={undefined}
                isRail={isRail}
                onNavigate={closeOverPage}
                opensNewTab
              />
              {/* Over the page the list of themes opens below the button,
                  inside the sidebar: to the right of it there are 119px of a
                  375px screen, and the list is 224px wide. */}
              <ThemeToggle
                isCollapsed={isRail}
                menuSide={isOverPage ? 'bottom' : 'right'}
              />
            </div>
          </nav>

          {/* The account and Sign Out */}
          <div
            suppressHydrationWarning
            className="border-sidebar-border space-y-0.5 border-t px-3 py-3"
          >
            <RailTooltip isRail={isRail} label={userName}>
              <Link
                href={ROUTES.ACCOUNT}
                onClick={closeOverPage}
                // The picture is 8px wider than an icon and has the same
                // middle, so the name begins where the other texts do
                className={cn(sidebarRowClass(isOnAccount), 'gap-2 px-2')}
                // Without a picture nothing else names the link in the rail
                aria-label={isRail ? userName : undefined}
                aria-current={markPage(ROUTES.ACCOUNT)}
              >
                {userAvatar ? (
                  <Image
                    src={userAvatar}
                    alt={userName}
                    width={24}
                    height={24}
                    className="h-6 w-6 shrink-0 rounded-full"
                  />
                ) : (
                  <span className="bg-sidebar-foreground/10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
                    <User className="h-4 w-4" />
                  </span>
                )}
                {!isRail && <span className="truncate">{userName}</span>}
              </Link>
            </RailTooltip>
            <NavButton
              icon={ICON_SIGN_OUT}
              label="Sign Out"
              onClick={() => void handleSignOut()}
              isRail={isRail}
            />
          </div>
        </aside>
      </div>
    </TooltipProvider>
  )
})
