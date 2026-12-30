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
  Eye,
  Gauge,
  Inbox,
  Crosshair,
  Settings,
  PlusCircle,
  HelpCircle,
  LogOut,
  Keyboard,
  FolderGit2,
  X,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import type React from 'react'
import {
  useEffect,
  useEffectEvent,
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
import {
  OPEN_COMMAND_PALETTE,
  openShortcutsHelp,
  type OpenCommandPaletteDetail,
} from '@/lib/events'
import { forgetAccountOnThisBrowser } from '@/lib/redux/forget-account-on-this-browser'
import { selectOffPageIds } from '@/lib/redux/slices/pageSwitchesSlice'
import { store, useAppSelector } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { hasNavigationShortcuts } from '@/lib/utils/has-navigation-shortcuts'
import { linkedCardHref } from '@/lib/utils/linked-card'

import { useNavigationShortcuts } from './useNavigationShortcuts'

/** How many repositories a search shows. A longer query narrows the rest. */
const REPOSITORY_RESULT_LIMIT = 8

/** Base styles for command item button */
const COMMAND_BUTTON_BASE =
  'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors pointer-coarse:min-h-11'
const COMMAND_BUTTON_SELECTED = 'bg-primary text-primary-foreground'
const COMMAND_BUTTON_UNSELECTED = 'hover:bg-muted'

/** Base styles for command item icon */
const COMMAND_ICON_SELECTED = 'text-primary-foreground'
const COMMAND_ICON_UNSELECTED = 'text-muted-foreground'

/** Base styles for command shortcut kbd. A touch screen has no such keys. */
const COMMAND_KBD_BASE = 'rounded px-1.5 py-0.5 text-xs pointer-coarse:hidden'
const COMMAND_KBD_SELECTED = 'bg-primary-foreground/20 text-primary-foreground'
const COMMAND_KBD_UNSELECTED = 'bg-muted text-muted-foreground'

/**
 * Board name of a repository: beside the repository from 640px, below it on a
 * phone, where the two on one line left "laststance/eslint-…" of a name.
 * Beside it, it is capped at 45% and allowed to shrink, so a long board name
 * cannot push the repository identifier off the row.
 */
const COMMAND_DETAIL_BASE = 'min-w-0 truncate text-xs sm:max-w-[45%]'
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
 * Finds the cards a search means, the likeliest first.
 *
 * Exists because only the first {@link REPOSITORY_RESULT_LIMIT} are listed:
 * in the order they arrive, `laststance/next` could stay hidden behind eight
 * repositories whose names begin with it, whatever the user types. Called by
 * {@link CommandPalette} when the search or the list changes.
 *
 * @param placements - The cards on all boards of the user.
 * @param query - What the user typed, trimmed and in lower case.
 * @returns The matches: the exact name, names that begin with the search,
 * other names, then cards that match by their board alone. Each by name.
 * @example
 * findPlacements(placements, 'next') // => next, next-msw-integration, my-next
 */
function findPlacements(
  placements: readonly BoardPlacement[],
  query: string,
): BoardPlacement[] {
  const rank = ({ identifier, boardName }: BoardPlacement): number => {
    const name = identifier.slice(identifier.indexOf('/') + 1)
    if (name === query || identifier === query) return 0
    if (name.startsWith(query)) return 1
    if (identifier.includes(query)) return 2
    return boardName.toLowerCase().includes(query) ? 3 : Infinity
  }

  return placements
    .map((placement) => ({ placement, rank: rank(placement) }))
    .filter((match) => match.rank !== Infinity)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.placement.identifier.localeCompare(b.placement.identifier),
    )
    .map(({ placement }) => placement)
}

/**
 * What the search says about the repositories besides those it lists.
 *
 * Exists so an empty list is not taken for "there is none": the repositories
 * arrive after the palette has opened, may not arrive at all, and only the
 * first {@link REPOSITORY_RESULT_LIMIT} are listed. Called by
 * {@link CommandPalette} while a search is typed.
 *
 * @param loadState - How far loading the repositories is.
 * @param matchCount - How many repositories match the search.
 * @returns
 * - A sentence to show under the results
 * - `null` when the list says it all
 * @example
 * describeRepositoryResults('loading', 0) // => 'Loading repositories…'
 * describeRepositoryResults('loaded', 23) // => 'Showing 8 of 23 repositories. …'
 * describeRepositoryResults('loaded', 3) // => null
 */
function describeRepositoryResults(
  loadState: 'loading' | 'loaded' | 'failed',
  matchCount: number,
): string | null {
  if (loadState === 'loading') return 'Loading repositories…'
  if (loadState === 'failed') {
    return 'Your repositories could not be loaded. Close the search and open it again.'
  }
  return matchCount > REPOSITORY_RESULT_LIMIT
    ? `Showing ${REPOSITORY_RESULT_LIMIT} of ${matchCount} repositories. Type more of the name to narrow them.`
    : null
}

/**
 * Command Palette Component
 *
 * Finds a repository on any board, and a command. It opens with ⌘K (Cmd+K on
 * Mac, Ctrl+K on Windows/Linux) and from the row "Search" of the sidebar.
 * - Search over repositories, by owner, name and board, and over commands
 * - Keyboard navigation; what opened it has the focus again when it is
 *   dismissed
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
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'failed'>(
    'loading',
  )
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Finds what opened the palette: it gets the focus back
  const findOpenerRef = useRef<OpenCommandPaletteDetail['findOpener']>(
    () => null,
  )
  const areKeysShown = hasNavigationShortcuts(usePathname())
  useNavigationShortcuts()

  const allCommands: Command[] = useMemo(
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
        id: 'vigil',
        label: 'Go to Vigil',
        icon: <Eye className="h-4 w-4" />,
        action: (): void => router.push(ROUTES.VIGIL),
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
          findOpenerRef.current()?.focus()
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
  // A page that is turned off has no command: they carry the id of their page.
  // "Go to Boards" has another one, because /boards is there all the same
  const offPageIds = useAppSelector(selectOffPageIds)
  const commands = useMemo(
    () => allCommands.filter(({ id }) => !offPageIds.some((off) => off === id)),
    [allCommands, offPageIds],
  )

  // Where each repository sits. Loaded when the palette opens. The previous
  // list is dropped as the load starts, so a card that moved cannot be opened
  // while the new answer is still on its way. A failure leaves the commands
  // usable.
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    setPlacements([])
    setLoadState('loading')
    const loadPlacements = async (): Promise<void> => {
      try {
        const result = await getUserRepoPlacements()
        if (cancelled) return
        setPlacements(result.success ? result.data.placements : [])
        setLoadState(result.success ? 'loaded' : 'failed')
      } catch {
        // The request never answered. The list was already cleared.
        if (!cancelled) setLoadState('failed')
      }
    }
    void loadPlacements()
    return (): void => {
      cancelled = true
    }
  }, [isOpen])

  // Repositories appear only while a search matches. An empty query keeps
  // the command list as it was.
  const query = search.trim().toLowerCase()
  const matchingPlacements = useMemo(
    () => (query.length === 0 ? [] : findPlacements(placements, query)),
    [placements, query],
  )
  const repositoryNote =
    query.length === 0
      ? null
      : describeRepositoryResults(loadState, matchingPlacements.length)

  const repositoryCommands = useMemo((): Command[] => {
    return matchingPlacements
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
  }, [matchingPlacements, router])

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

  /**
   * Opens the palette with an empty search.
   * @param findOpener - Finds the element that gets the focus back.
   */
  const open = (findOpener: OpenCommandPaletteDetail['findOpener']): void => {
    findOpenerRef.current = findOpener
    setSearch('')
    setSelectedIndex(0)
    setIsOpen(true)
  }

  /**
   * Closes the palette without a command and hands the focus back. A command
   * leads elsewhere, so it closes the palette without this.
   */
  const dismiss = (): void => {
    setIsOpen(false)
    findOpenerRef.current()?.focus()
  }

  // The row "Search" of the sidebar opens it
  const handleOpenRequest = useEffectEvent(
    (event: CustomEvent<OpenCommandPaletteDetail>): void =>
      open(event.detail.findOpener),
  )

  // ⌘K opens and closes it, Escape closes it
  const handleKeyDown = useEffectEvent((e: KeyboardEvent): void => {
    // In a note ⌘K is Link, a key of the editor
    const isForEditor =
      e.target instanceof HTMLElement && e.target.isContentEditable
    if ((e.metaKey || e.ctrlKey) && e.key === 'k' && !isForEditor) {
      e.preventDefault()
      if (isOpen) {
        dismiss()
        return
      }
      const focused = document.activeElement
      open(() => (focused instanceof HTMLElement ? focused : null))
    }

    if (e.key === 'Escape' && isOpen) dismiss()
  })

  useEffect(() => {
    const onOpenRequest = (
      event: CustomEvent<OpenCommandPaletteDetail>,
    ): void => handleOpenRequest(event)
    const onKeyDown = (event: KeyboardEvent): void => handleKeyDown(event)

    window.addEventListener(OPEN_COMMAND_PALETTE, onOpenRequest)
    window.addEventListener('keydown', onKeyDown)
    return (): void => {
      window.removeEventListener(OPEN_COMMAND_PALETTE, onOpenRequest)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // The field takes the typing as soon as the palette is open. Not autoFocus:
  // opened again while it fades out, the field is not mounted anew. Not in
  // `open` either: until React has drawn it as open, what fades out is inert.
  useLayoutEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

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
              onClick={dismiss}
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
                  placeholder="Find a repository or command"
                  className="text-foreground placeholder:text-muted-foreground h-14 min-w-0 flex-1 bg-transparent focus:outline-none"
                  // The name of a repository is no word to correct
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <kbd className="bg-muted text-muted-foreground hidden rounded px-2 py-1 text-xs sm:pointer-fine:inline-block">
                  ESC
                </kbd>
                {/* In place of the key: a touch screen has none, and on a phone
                    little of the page is left beside the palette to press */}
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Close search"
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none sm:pointer-fine:hidden"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Command List. As high as its commands, so Sign Out, the last
                  one, is in view. In a low window it ends 1rem above the
                  bottom edge and scrolls: 7rem are the search field, the
                  footer and that gap. */}
              <div
                ref={listRef}
                className="max-h-[calc(90dvh-7rem)] overflow-y-auto p-2 sm:max-h-[calc(85dvh-7rem)]"
              >
                {flatCommands.length === 0 && repositoryNote === null ? (
                  <div className="text-muted-foreground py-8 text-center">
                    No repositories or commands found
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
                            <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                              <span className="min-w-0 truncate sm:flex-1">
                                {cmd.label}
                              </span>
                              {cmd.detail && (
                                <span className={styles?.detail}>
                                  {cmd.detail}
                                </span>
                              )}
                            </span>
                            {cmd.shortcut && (
                              <kbd className={styles?.kbd}>{cmd.shortcut}</kbd>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  ))
                )}
                {/* Always there, so a screen reader hears the text change */}
                <p
                  role="status"
                  className="text-muted-foreground px-3 text-sm not-empty:py-2"
                >
                  {repositoryNote}
                </p>
              </div>

              {/* Footer. Not on a touch screen, which has no such keys */}
              <div className="border-border border-t px-4 py-2 pointer-coarse:hidden">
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
