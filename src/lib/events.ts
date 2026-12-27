/**
 * Custom Event Names for cross-component communication
 *
 * This module provides a type-safe way to dispatch and listen for
 * custom events across React components without prop drilling.
 */

/**
 * Event name for opening the ShortcutsHelp modal.
 * Dispatched from Sidebar and CommandPalette, listened by ShortcutsHelp component.
 */
export const OPEN_SHORTCUTS_HELP = 'gitbox:open-shortcuts-help' as const

/**
 * Dispatch event to open ShortcutsHelp modal.
 *
 * @example
 * // In Sidebar component
 * import { openShortcutsHelp } from '@/lib/events'
 *
 * <button onClick={openShortcutsHelp}>Shortcuts</button>
 */
export function openShortcutsHelp(): void {
  window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_HELP))
}

/**
 * Event name for opening the command palette.
 * Dispatched from Sidebar, listened by CommandPalette component.
 */
export const OPEN_COMMAND_PALETTE = 'gitbox:open-command-palette' as const

/** What the event carries. */
export interface OpenCommandPaletteDetail {
  /** Finds the element that gets the focus when the palette is dismissed. */
  findOpener: () => HTMLElement | null
}

declare global {
  interface WindowEventMap {
    [OPEN_COMMAND_PALETTE]: CustomEvent<OpenCommandPaletteDetail>
  }
}

/**
 * Dispatch event to open the command palette, which searches repositories and
 * commands. Called by the "Search" row of {@link Sidebar}.
 *
 * @param findOpener - Asked when the palette is dismissed, not now: on a phone
 *   the sidebar closes as the palette opens, and its rows are mounted anew.
 * @returns Nothing. Without a palette on the page nothing opens.
 * @example
 * openCommandPalette(() => searchRowRef.current)
 */
export function openCommandPalette(
  findOpener: OpenCommandPaletteDetail['findOpener'],
): void {
  window.dispatchEvent(
    new CustomEvent<OpenCommandPaletteDetail>(OPEN_COMMAND_PALETTE, {
      detail: { findOpener },
    }),
  )
}
