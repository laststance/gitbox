'use client'

import {
  ArrowDown,
  ArrowUp,
  Bell,
  Keyboard,
  Command,
  CornerDownLeft,
  RotateCcw,
  Eye,
  HelpCircle,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
} from 'lucide-react'
import { usePathname } from 'next/navigation'
import type React from 'react'
import { useEffect, useState, memo } from 'react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  SIDEBAR_PAGES,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'
import { OPEN_SHORTCUTS_HELP } from '@/lib/events'
import { selectOffPageIds } from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppSelector } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { hasNavigationShortcuts } from '@/lib/utils/has-navigation-shortcuts'
import { isTypingTarget } from '@/lib/utils/is-typing-target'

interface ShortcutItem {
  key: string
  description: string
  icon: React.ReactNode
  category: string
  /**
   * Asked with the path of the page and the pages that are turned off: a key is
   * named only where it works
   */
  worksOn?: (
    pathname: string | null,
    offPageIds: readonly SidebarPageId[],
  ) => boolean
}

/** Whether the page has the field that `/` leads to ({@link RepositorySearchField}). */
function hasRepositorySearch(
  pathname: string | null,
  offPageIds: readonly SidebarPageId[],
): boolean {
  return (['inbox', 'focus', 'cockpit'] as const).some((id) =>
    isShown(id, pathname, offPageIds),
  )
}

/** Whether the page has the rows J and K lead through ({@link useVigilKeys}). */
function isVigil(
  pathname: string | null,
  offPageIds: readonly SidebarPageId[],
): boolean {
  return isShown('vigil', pathname, offPageIds)
}

/** Whether the user is on a page that is on: one that is off has no keys. */
function isShown(
  id: SidebarPageId,
  pathname: string | null,
  offPageIds: readonly SidebarPageId[],
): boolean {
  return pathname === SIDEBAR_PAGES[id].route && !offPageIds.includes(id)
}

/**
 * Keyboard shortcuts definition
 * Static data — no dependency on props or state
 */
const shortcuts: ShortcutItem[] = [
  {
    key: 'Tab',
    description: 'Navigate between cards',
    icon: <Keyboard className="h-4 w-4" />,
    category: 'Navigation',
  },
  {
    key: '.',
    description: 'Open overflow menu',
    icon: <MoreHorizontal className="h-4 w-4" />,
    category: 'Navigation',
  },
  {
    key: '/',
    description: 'Search repositories',
    icon: <Search className="h-4 w-4" />,
    category: 'Navigation',
    worksOn: hasRepositorySearch,
  },
  {
    key: 'J',
    description: 'Go to the next repository',
    icon: <ArrowDown className="h-4 w-4" />,
    category: 'Navigation',
    worksOn: isVigil,
  },
  {
    key: 'K',
    description: 'Go to the previous repository',
    icon: <ArrowUp className="h-4 w-4" />,
    category: 'Navigation',
    worksOn: isVigil,
  },
  {
    key: '⌥ T',
    description: 'Go to the notifications',
    icon: <Bell className="h-4 w-4" />,
    category: 'Navigation',
  },
  {
    key: 'Enter',
    description: 'Open card',
    icon: <CornerDownLeft className="h-4 w-4" />,
    category: 'Actions',
    // Not on Vigil, also when that page is off: it has no card then
    worksOn: (pathname) => pathname !== SIDEBAR_PAGES.vigil.route,
  },
  {
    key: 'Enter',
    description: 'Open the details of the repository',
    icon: <CornerDownLeft className="h-4 w-4" />,
    category: 'Actions',
    worksOn: isVigil,
  },
  {
    key: 'E',
    description: 'Show or hide the quiet repositories',
    icon: <Eye className="h-4 w-4" />,
    category: 'Actions',
    worksOn: isVigil,
  },
  {
    key: 'Z',
    description: 'Undo last operation',
    icon: <RotateCcw className="h-4 w-4" />,
    category: 'Actions',
  },
  {
    key: '?',
    description: 'Show/hide this help',
    icon: <HelpCircle className="h-4 w-4" />,
    category: 'Help',
  },
  {
    key: '⌘ K',
    description: 'Search repositories and commands',
    icon: <Command className="h-4 w-4" />,
    category: 'Navigation',
  },
  {
    key: 'G B',
    description: 'Go to Boards',
    icon: <LayoutGrid className="h-4 w-4" />,
    category: 'Navigation',
    worksOn: hasNavigationShortcuts,
  },
  {
    key: 'G S',
    description: 'Go to Settings',
    icon: <Settings className="h-4 w-4" />,
    category: 'Navigation',
    worksOn: hasNavigationShortcuts,
  },
  {
    key: 'N',
    description: 'Create a new board',
    icon: <Plus className="h-4 w-4" />,
    category: 'Actions',
    worksOn: hasNavigationShortcuts,
  },
]

/**
 * Group shortcuts by category
 *
 * @param items - The shortcuts to list.
 * @returns The same shortcuts by category, in the order of the list.
 * @example
 * groupByCategory(shortcuts).Help // => [{ key: '?', … }]
 */
const groupByCategory = (
  items: readonly ShortcutItem[],
): Record<string, ShortcutItem[]> =>
  items.reduce<Record<string, ShortcutItem[]>>((groups, shortcut) => {
    ;(groups[shortcut.category] ??= []).push(shortcut)
    return groups
  }, {})

interface ShortcutsHelpProps {
  defaultOpen?: boolean
}

/**
 * Shortcuts Help Component
 *
 * A modal dialog displaying keyboard shortcuts help.
 * - Accessible via ? key
 * - Categorized shortcuts (Navigation, Actions, Help)
 * - ESC key to close
 * - WCAG AA accessibility compliance
 * - Accessible table format
 */
export const ShortcutsHelp = memo(function ShortcutsHelp({
  defaultOpen = false,
}: ShortcutsHelpProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const pathname = usePathname()
  const offPageIds = useAppSelector(selectOffPageIds)
  const shownShortcuts = groupByCategory(
    shortcuts.filter(
      ({ worksOn }) => !worksOn || worksOn(pathname, offPageIds),
    ),
  )

  /**
   * Handle dialog open state changes.
   * Wraps setState to comply with no-set-state-prop-drilling rule.
   *
   * @param open - Whether the dialog should be open
   */
  const handleOpenChange = (open: boolean): void => {
    setIsOpen(open)
  }

  /**
   * Keyboard event handler
   * Requirements: ? key to show help, ESC key to close
   */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      // ? key to toggle, where it is no text the user types
      if (
        event.key === '?' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingTarget(event.target)
      ) {
        event.preventDefault()
        setIsOpen((prev) => !prev)
      }

      // ESC key to close
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return (): void => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  /**
   * Custom event listener for opening modal from Sidebar
   * Allows Shortcuts link in Sidebar to trigger this modal
   */
  useEffect(() => {
    const handleOpenShortcuts = (): void => {
      setIsOpen(true)
    }

    window.addEventListener(OPEN_SHORTCUTS_HELP, handleOpenShortcuts)
    return (): void =>
      window.removeEventListener(OPEN_SHORTCUTS_HELP, handleOpenShortcuts)
  }, [])

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        data-testid="shortcuts-help-modal"
        aria-describedby="keyboard-shortcuts-description"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-5 w-5" />
            Keyboard Shortcuts
          </DialogTitle>
          <DialogDescription id="keyboard-shortcuts-description">
            List of keyboard shortcuts for the GitHub Repository management app
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-6">
          {Object.entries(shownShortcuts).map(([category, items]) => (
            <div key={category} className="space-y-3">
              <h3 className="text-foreground text-sm font-semibold tracking-wider uppercase">
                {category}
              </h3>
              <div className="border-border overflow-hidden rounded-lg border">
                <table className="w-full">
                  <thead className="sr-only">
                    <tr>
                      <th scope="col" className="max-sm:hidden">
                        Icon
                      </th>
                      <th scope="col">Shortcut Key</th>
                      <th scope="col">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {items.map((shortcut) => (
                      <tr
                        key={shortcut.key}
                        className="hover:bg-muted/50 transition-colors"
                      >
                        {/* A phone has no room for a third column */}
                        <td className="w-12 px-4 py-3 max-sm:hidden">
                          <div className="text-muted-foreground flex items-center justify-center">
                            {shortcut.icon}
                          </div>
                        </td>
                        <td className="w-px px-4 py-3 whitespace-nowrap sm:w-32">
                          <kbd className="bg-muted border-border inline-flex min-w-12 items-center justify-center rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm">
                            {shortcut.key}
                          </kbd>
                        </td>
                        <td className="px-4 py-3 text-sm max-sm:pl-0">
                          {shortcut.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>

        <div className="border-border mt-6 border-t pt-4">
          <p className="text-muted-foreground text-center text-sm">
            <kbd className="bg-muted border-border rounded border px-2 py-1 text-xs font-semibold">
              ?
            </kbd>{' '}
            or{' '}
            <kbd className="bg-muted border-border rounded border px-2 py-1 text-xs font-semibold">
              ESC
            </kbd>{' '}
            to close this dialog
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}, areServerRenderedPropsEqual)
