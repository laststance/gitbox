'use client'

import {
  LazyMotion,
  m,
  domAnimation,
  AnimatePresence,
  useReducedMotion,
} from 'framer-motion'
import {
  Search,
  Home,
  Gauge,
  Inbox,
  Crosshair,
  Settings,
  PlusCircle,
  HelpCircle,
  LogOut,
  Keyboard,
  FolderGit2,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import type React from 'react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  memo,
} from 'react'

import { signOut } from '@/lib/actions/auth'
import { getUserRepoPlacements } from '@/lib/actions/board-data'
import type { BoardPlacement } from '@/lib/actions/repo-card-duplicates'
import { ROUTES } from '@/lib/constants/routes'
import { openShortcutsHelp } from '@/lib/events'
import { forgetAccountOnThisBrowser } from '@/lib/redux/forget-account-on-this-browser'
import { store } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { hasNavigationShortcuts } from '@/lib/utils/has-navigation-shortcuts'
import { linkedCardHref } from '@/lib/utils/linked-card'

import { useNavigationShortcuts } from './useNavigationShortcuts'

/** How many repositories a search shows. A shorter query narrows the rest. */
const REPOSITORY_RESULT_LIMIT = 8

/** Base styles for command item button */
const COMMAND_BUTTON_BASE =
  'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors'
const COMMAND_BUTTON_SELECTED = 'bg-primary text-primary-foreground'
const COMMAND_BUTTON_UNSELECTED = 'hover:bg-muted'

/** Base styles for command item icon */
const COMMAND_ICON_SELECTED = 'text-primary-foreground'
const COMMAND_ICON_UNSELECTED = 'text-muted-foreground'

/** Base styles for command shortcut kbd */
const COMMAND_KBD_BASE = 'rounded px-1.5 py-0.5 text-xs'
const COMMAND_KBD_SELECTED = 'bg-primary-foreground/20 text-primary-foreground'
const COMMAND_KBD_UNSELECTED = 'bg-muted text-muted-foreground'

/**
 * Board name beside a repository. Capped at 45% and allowed to shrink, so a
 * long board name cannot push the repository identifier off the row.
 */
const COMMAND_DETAIL_BASE = 'max-w-[45%] min-w-0 truncate text-xs'
const COMMAND_DETAIL_SELECTED = `text-primary-foreground ${COMMAND_DETAIL_BASE}`
const COMMAND_DETAIL_UNSELECTED = `text-muted-foreground ${COMMAND_DETAIL_BASE}`

interface Command {
  id: string
  label: string
  /** Board name, shown beside a repository. */
  detail?: string
  icon: React.ReactNode
  shortcut?: string
  action: () => void
  category: 'navigation' | 'actions' | 'settings' | 'repositories'
}

/**
 * Command Palette Component
 *
 * A global command palette accessible via ⌘K (Cmd+K on Mac, Ctrl+K on Windows/Linux).
 * - Global command search
 * - Keyboard navigation with proper focus management
 * - Quick access to navigation, actions, and settings
 * - Categorized commands with shortcuts display
 */
export const CommandPalette = memo(function CommandPalette() {
  const router = useRouter()
  const prefersReducedMotion = useReducedMotion()
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [placements, setPlacements] = useState<BoardPlacement[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // What had the focus when the palette opened: the help dialog hands it back
  const openerRef = useRef<Element | null>(null)
  const areKeysShown = hasNavigationShortcuts(usePathname())
  useNavigationShortcuts()

  const commands: Command[] = useMemo(
    () => [
      // Navigation
      {
        id: 'home',
        label: 'Go to Boards',
        icon: <Home className="h-4 w-4" />,
        shortcut: areKeysShown ? 'G B' : undefined,
        action: (): void => router.push('/boards'),
        category: 'navigation',
      },
      {
        id: 'inbox',
        label: 'Go to Repository Inbox',
        icon: <Inbox className="h-4 w-4" />,
        action: (): void => router.push(ROUTES.INBOX),
        category: 'navigation',
      },
      {
        id: 'focus',
        label: 'Go to Focus Board',
        icon: <Crosshair className="h-4 w-4" />,
        action: (): void => router.push(ROUTES.FOCUS),
        category: 'navigation',
      },
      {
        id: 'cockpit',
        label: 'Go to Project Cockpit',
        icon: <Gauge className="h-4 w-4" />,
        action: (): void => router.push(ROUTES.COCKPIT),
        category: 'navigation',
      },
      {
        id: 'settings',
        label: 'Go to Settings',
        icon: <Settings className="h-4 w-4" />,
        shortcut: areKeysShown ? 'G S' : undefined,
        action: (): void => router.push('/settings'),
        category: 'navigation',
      },
      // Actions
      {
        id: 'new-board',
        label: 'Create New Board',
        icon: <PlusCircle className="h-4 w-4" />,
        shortcut: areKeysShown ? 'N' : undefined,
        action: (): void => router.push('/boards/new'),
        category: 'actions',
      },
      // Settings
      {
        id: 'shortcuts',
        label: 'Keyboard Shortcuts',
        icon: <Keyboard className="h-4 w-4" />,
        shortcut: '?',
        action: (): void => {
          setIsOpen(false)
          // The dialog remembers what has the focus as it opens, and the
          // search field of the palette is about to go
          if (openerRef.current instanceof HTMLElement)
            openerRef.current.focus()
          openShortcutsHelp()
        },
        category: 'settings',
      },
      {
        id: 'help',
        label: 'Help & Documentation',
        icon: <HelpCircle className="h-4 w-4" />,
        action: () =>
          window.open('https://github.com/laststance/gitbox', '_blank'),
        category: 'settings',
      },
      {
        id: 'logout',
        label: 'Sign Out',
        icon: <LogOut className="h-4 w-4" />,
        action: async (): Promise<void> => {
          // The write lands before the redirect, which would cancel a save still waiting
          await forgetAccountOnThisBrowser(store)
          await signOut()
          router.push('/login')
        },
        category: 'settings',
      },
    ],
    [router, areKeysShown],
  )

  // Where each repository sits. Loaded when the palette opens. The previous
  // list is dropped as the load starts, so a card that moved cannot be opened
  // while the new answer is still on its way. A failure leaves the commands
  // usable.
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    setPlacements([])
    const loadPlacements = async (): Promise<void> => {
      try {
        const result = await getUserRepoPlacements()
        if (cancelled) return
        setPlacements(result.success ? result.data.placements : [])
      } catch {
        // The request never answered. The list was already cleared.
        if (!cancelled) setPlacements([])
      }
    }
    void loadPlacements()
    return (): void => {
      cancelled = true
    }
  }, [isOpen])

  // Repositories appear only while a search matches. An empty query keeps
  // the command list as it was.
  const repositoryCommands = useMemo((): Command[] => {
    const query = search.trim().toLowerCase()
    if (query.length === 0) return []
    return placements
      .filter(
        (placement) =>
          placement.identifier.includes(query) ||
          placement.boardName.toLowerCase().includes(query),
      )
      .slice(0, REPOSITORY_RESULT_LIMIT)
      .map((placement) => ({
        id: `repo-${placement.cardId}`,
        label: placement.identifier,
        detail: placement.boardName,
        icon: <FolderGit2 className="h-4 w-4" />,
        action: (): void => {
          router.push(linkedCardHref(placement.boardId, placement.cardId))
        },
        category: 'repositories',
      }))
  }, [placements, router, search])

  // Filter commands based on search
  const filteredCommands = useMemo(
    () => [
      ...repositoryCommands,
      ...commands.filter((cmd) =>
        cmd.label.toLowerCase().includes(search.toLowerCase()),
      ),
    ],
    [commands, repositoryCommands, search],
  )

  // Group commands by category
  const groupedCommands = useMemo(
    () =>
      filteredCommands.reduce(
        (acc, cmd) => {
          if (!acc[cmd.category]) {
            acc[cmd.category] = []
          }
          acc[cmd.category]!.push(cmd)
          return acc
        },
        {} as Record<string, Command[]>,
      ),
    [filteredCommands],
  )

  const categoryLabels: Record<string, string> = {
    repositories: 'Repositories',
    navigation: 'Navigation',
    actions: 'Actions',
    settings: 'Settings',
  }

  // Flatten for keyboard navigation
  const flatCommands = useMemo(
    () => Object.values(groupedCommands).flat(),
    [groupedCommands],
  )

  // Repositories arrive after the palette is open. Keep the highlight on the
  // command the user already chose; a new search still starts at the first row.
  const [trackedCommandIds, setTrackedCommandIds] = useState<string[]>([])
  const [trackedSearch, setTrackedSearch] = useState('')
  const flatCommandIds = flatCommands.map((command) => command.id)
  const commandListChanged =
    flatCommandIds.length !== trackedCommandIds.length ||
    flatCommandIds.some((id, index) => id !== trackedCommandIds[index])
  if (commandListChanged || search !== trackedSearch) {
    const previousCommandId = trackedCommandIds[selectedIndex]
    setTrackedCommandIds(flatCommandIds)
    setTrackedSearch(search)
    if (commandListChanged && search === trackedSearch) {
      const nextIndex =
        previousCommandId === undefined
          ? -1
          : flatCommandIds.indexOf(previousCommandId)
      setSelectedIndex(nextIndex === -1 ? 0 : nextIndex)
    }
  }

  /**
   * Memoized styles for each command item based on current selectedIndex.
   * Returns a Map of command id -> { button, icon, kbd, detail } classNames.
   */
  const commandStyles = useMemo(() => {
    const styles = new Map<
      string,
      { button: string; icon: string; kbd: string; detail: string }
    >()
    flatCommands.forEach((cmd, index) => {
      const isSelected = index === selectedIndex
      styles.set(cmd.id, {
        button: `${COMMAND_BUTTON_BASE} ${isSelected ? COMMAND_BUTTON_SELECTED : COMMAND_BUTTON_UNSELECTED}`,
        icon: isSelected ? COMMAND_ICON_SELECTED : COMMAND_ICON_UNSELECTED,
        kbd: `${COMMAND_KBD_BASE} ${isSelected ? COMMAND_KBD_SELECTED : COMMAND_KBD_UNSELECTED}`,
        detail: isSelected
          ? COMMAND_DETAIL_SELECTED
          : COMMAND_DETAIL_UNSELECTED,
      })
    })
    return styles
  }, [flatCommands, selectedIndex])

  /**
   * Handles search input changes and resets selection to first item.
   * This pattern avoids useEffect setState by handling the reset inline.
   * @param e - The change event from the search input.
   */
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    setSearch(e.target.value)
    setSelectedIndex(0)
  }

  // Open/close with ⌘K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        // Its own search field has the focus while the palette is open
        if (document.activeElement !== inputRef.current) {
          openerRef.current = document.activeElement
        }
        setIsOpen((prev) => !prev)
        setSearch('')
        setSelectedIndex(0)
      }

      if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return (): void => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Focus is handled by autoFocus on the input element
  // No useEffect needed - autoFocus is the appropriate pattern for initial focus

  /**
   * Handles keyboard navigation within the command palette.
   * @param e - The keyboard event from the input element.
   * - ArrowDown: Move selection to the next command (wraps around).
   * - ArrowUp: Move selection to the previous command (wraps around).
   * - Enter: Execute the currently selected command and close the palette.
   */
  const handleInputKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % flatCommands.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(
        (prev) => (prev - 1 + flatCommands.length) % flatCommands.length,
      )
    } else if (e.key === 'Enter' && flatCommands[selectedIndex]) {
      e.preventDefault()
      flatCommands[selectedIndex].action()
      setIsOpen(false)
    }
  }

  // Scroll selected item into view synchronously before paint
  // useLayoutEffect ensures scroll happens before browser paint
  useLayoutEffect(() => {
    if (listRef.current) {
      const selectedElement = listRef.current.querySelector(
        `[data-index="${selectedIndex}"]`,
      )
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest' })
      }
    }
  }, [selectedIndex])

  const handleClose = (): void => {
    setIsOpen(false)
    setSearch('')
  }

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop */}
            <m.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : undefined }}
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
              data-testid="command-palette-backdrop"
              onClick={handleClose}
            />

            {/* Palette */}
            <m.div
              initial={
                prefersReducedMotion
                  ? false
                  : { opacity: 0, scale: 0.95, y: -20 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.95, y: -20 }
              }
              transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
              className="border-border bg-popover fixed top-[10dvh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl border shadow-2xl sm:top-[15dvh]"
              // A layer over the page for isOverlayOpen: it has no role that
              // says so, and a key typed here must not act on the board
              data-overlay
            >
              {/* Search Input */}
              <div className="border-border flex items-center gap-3 border-b px-4">
                <Search className="text-muted-foreground h-5 w-5" />
                <input
                  ref={inputRef}
                  type="text"
                  value={search}
                  onChange={handleSearchChange}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Search commands..."
                  className="text-foreground placeholder:text-muted-foreground h-14 flex-1 bg-transparent focus:outline-none"
                  autoFocus
                />
                <kbd className="bg-muted text-muted-foreground hidden rounded px-2 py-1 text-xs sm:inline-block">
                  ESC
                </kbd>
              </div>

              {/* Command List. As high as its commands, so Sign Out, the last
                  one, is in view. In a low window it ends 1rem above the
                  bottom edge and scrolls: 7rem are the search field, the
                  footer and that gap. */}
              <div
                ref={listRef}
                className="max-h-[calc(90dvh-7rem)] overflow-y-auto p-2 sm:max-h-[calc(85dvh-7rem)]"
              >
                {flatCommands.length === 0 ? (
                  <div className="text-muted-foreground py-8 text-center">
                    No commands found
                  </div>
                ) : (
                  Object.entries(groupedCommands).map(([category, cmds]) => (
                    <div key={category} className="mb-2 last:mb-0">
                      <div className="text-muted-foreground mb-1 px-2 text-xs font-medium">
                        {categoryLabels[category]}
                      </div>
                      {cmds.map((cmd) => {
                        const globalIndex = flatCommands.findIndex(
                          (c) => c.id === cmd.id,
                        )
                        const styles = commandStyles.get(cmd.id)
                        return (
                          <button
                            type="button"
                            key={cmd.id}
                            data-index={globalIndex}
                            onClick={() => {
                              cmd.action()
                              setIsOpen(false)
                            }}
                            className={styles?.button}
                          >
                            <span className={styles?.icon}>{cmd.icon}</span>
                            <span className="min-w-0 flex-1 truncate">
                              {cmd.label}
                            </span>
                            {cmd.detail && (
                              <span className={styles?.detail}>
                                {cmd.detail}
                              </span>
                            )}
                            {cmd.shortcut && (
                              <kbd className={styles?.kbd}>{cmd.shortcut}</kbd>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="border-border border-t px-4 py-2">
                <div className="text-muted-foreground flex items-center gap-4 text-xs">
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted rounded px-1.5 py-0.5">↑↓</kbd>
                    Navigate
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted rounded px-1.5 py-0.5">↵</kbd>
                    Select
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="bg-muted rounded px-1.5 py-0.5">esc</kbd>
                    Close
                  </span>
                </div>
              </div>
            </m.div>
          </>
        )}
      </AnimatePresence>
    </LazyMotion>
  )
}, areServerRenderedPropsEqual)
