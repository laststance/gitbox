'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { ROUTES } from '@/lib/constants/routes'
import { isOverlayOpen } from '@/lib/utils/is-overlay-open'
import { isTypingTarget } from '@/lib/utils/is-typing-target'

/** How long after G the second key of G B or G S still counts. */
const SECOND_KEY_TIME_LIMIT_MS = 1_500

/** Where G B and G S lead, by their second key. */
const DESTINATION_AFTER_G: Readonly<Record<string, string>> = {
  b: ROUTES.BOARDS,
  s: ROUTES.SETTINGS,
}

/**
 * The pages of a signed-in user. On the landing page and the documents a
 * letter must not lead away.
 */
const PATHS_WITH_SHORTCUTS = ['/board', ROUTES.SETTINGS, ROUTES.ACCOUNT]

/**
 * The shortcuts the command palette names beside its commands: G then B opens
 * the boards, G then S the settings, N the form for a new board.
 *
 * Called once by {@link CommandPalette}, which is on every page. The palette
 * showed these keys from the start and nothing listened for them.
 *
 * A key is left alone while the user types in a field, while a dialog, a menu
 * or the palette lies over the page, and together with ⌘, Ctrl or Alt.
 *
 * @example
 * useNavigationShortcuts()
 */
export function useNavigationShortcuts(): void {
  const router = useRouter()
  const pathname = usePathname()
  const hasShortcuts = PATHS_WITH_SHORTCUTS.some((path) =>
    pathname?.startsWith(path),
  )

  useEffect(() => {
    if (!hasShortcuts) return
    let pressedGAt: number | null = null

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      if (event.defaultPrevented || isTypingTarget(event.target)) return

      const key = event.key.toLowerCase()
      const isAfterG =
        pressedGAt !== null &&
        event.timeStamp - pressedGAt <= SECOND_KEY_TIME_LIMIT_MS
      pressedGAt = key === 'g' ? event.timeStamp : null

      const destination = isAfterG
        ? DESTINATION_AFTER_G[key]
        : key === 'n'
          ? ROUTES.BOARDS_NEW
          : undefined
      // Asked last: it searches the document
      if (destination === undefined || isOverlayOpen()) return
      event.preventDefault()
      router.push(destination)
    }

    window.addEventListener('keydown', handleKeyDown)
    return (): void => window.removeEventListener('keydown', handleKeyDown)
  }, [hasShortcuts, router])
}
