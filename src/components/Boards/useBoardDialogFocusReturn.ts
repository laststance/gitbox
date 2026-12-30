import { useCallback, useRef, type RefObject } from 'react'

import { ROUTES } from '@/lib/constants/routes'

/**
 * Says where the keyboard focus goes when Rename Board or Delete Board closes.
 *
 * Exists because both are opened from a menu item that is gone by then: Radix
 * has nothing to give the focus back to, and it landed on the page itself.
 * Called by {@link BoardCard}; {@link useCardDialogFocusReturn} does the same
 * for the dialogs of a card on a board.
 *
 * @param boardId - The board of the card, as its link has it in `data-board-link`.
 * @returns
 * - `menuButtonRef`: for the button that opens the menu
 * - `rememberSuccessor`: call it right before the board leaves the list
 * - `handleCloseAutoFocus`: for `onCloseAutoFocus` of both dialogs
 * @example
 * const { menuButtonRef, rememberSuccessor, handleCloseAutoFocus } = useBoardDialogFocusReturn(board.id)
 */
export function useBoardDialogFocusReturn(boardId: string): {
  menuButtonRef: RefObject<HTMLButtonElement | null>
  rememberSuccessor: () => void
  handleCloseAutoFocus: (event: Event) => void
} {
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const successorRef = useRef<HTMLElement>(null)

  const rememberSuccessor = useCallback(() => {
    const links = [
      ...document.querySelectorAll<HTMLElement>('[data-board-link]'),
    ]
    const index = links.findIndex((link) => link.dataset.boardLink === boardId)
    successorRef.current =
      links[index + 1] ??
      links[index - 1] ??
      document.querySelector<HTMLElement>(`main a[href="${ROUTES.BOARDS_NEW}"]`)
  }, [boardId])

  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault()
    const target = successorRef.current ?? menuButtonRef.current
    target?.focus()
  }, [])

  return { menuButtonRef, rememberSuccessor, handleCloseAutoFocus }
}
