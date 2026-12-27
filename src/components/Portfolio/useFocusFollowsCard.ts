/**
 * useFocusFollowsCard Hook
 *
 * Keeps the keyboard focus on a card of Focus Board that changes its column.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type RefObject,
} from 'react'

import { isHTMLElement } from '@/lib/utils/dom'

import { focusWithoutJump } from './focus-without-jump'

/** `data-card-control` of a card's control. */
type CardControl =
  'handle' | 'next-action' | 'compare' | 'details' | 'next-step'

interface UseFocusFollowsCardReturn {
  /** `onFocus` of the page. */
  rememberFocus: (event: FocusEvent) => void
  /** `onBlur` of the page. */
  forgetFocus: () => void
  /** Puts the focus on a card, or on the search field when it is not shown. */
  focusCard: (repositoryId: number, control: CardControl) => void
}

/**
 * Puts the focus back on the same control of a card that went to another
 * column.
 *
 * React builds the card anew there, and the control that had the focus is
 * gone: the browser then puts the focus on the page itself, and a keyboard
 * user starts again from the top. It does not matter what moved the card: a
 * button, a drop, or a refusal that put it back.
 *
 * Called by {@link FocusBoard}.
 *
 * @param pageRef - The element that holds the cards and the search field.
 * @param repositories - What the page shows. The focus is looked after each
 *   time this changes.
 * @returns See {@link UseFocusFollowsCardReturn}.
 * @example
 * const { rememberFocus, forgetFocus, focusCard } = useFocusFollowsCard(pageRef, repositories)
 * <div ref={pageRef} onFocus={rememberFocus} onBlur={forgetFocus}>
 */
export function useFocusFollowsCard(
  pageRef: RefObject<HTMLElement | null>,
  repositories: readonly unknown[],
): UseFocusFollowsCardReturn {
  /** The control of a card that has the focus, or had it when it went. */
  const focusedRef = useRef<{
    repositoryId: number
    control: CardControl
  } | null>(null)
  /** What was used last. The page scrolls to a card for the keyboard only. */
  const isKeyboardUserRef = useRef(false)

  useEffect(() => {
    const noteKey = (event: KeyboardEvent): void => {
      // Without a key it is the one that ends a drag ({@link DraggableFocusCard})
      if (event.key) isKeyboardUserRef.current = true
    }
    const notePointer = (): void => {
      isKeyboardUserRef.current = false
    }
    // Before anything on the page answers, and also in a dialog over it
    window.addEventListener('keydown', noteKey, true)
    window.addEventListener('pointerdown', notePointer, true)
    return (): void => {
      window.removeEventListener('keydown', noteKey, true)
      window.removeEventListener('pointerdown', notePointer, true)
    }
  }, [])

  const rememberFocus = useCallback((event: FocusEvent): void => {
    const card = event.target.closest<HTMLElement>('[data-repository-id]')
    const control = event.target.closest<HTMLElement>('[data-card-control]')
    focusedRef.current = card
      ? {
          repositoryId: Number(card.dataset.repositoryId),
          control: (control?.dataset.cardControl ?? 'details') as CardControl,
        }
      : null
  }, [])

  // React does not call it for an element that it takes off the page: what
  // is remembered then is the control that went
  const forgetFocus = useCallback((): void => {
    focusedRef.current = null
  }, [])

  const focusCard = useCallback(
    (repositoryId: number, control: CardControl): void => {
      const card = pageRef.current?.querySelector(
        `[data-repository-id="${repositoryId}"]`,
      )
      const element =
        card?.querySelector(`[data-card-control="${control}"]`) ??
        card?.querySelector('[data-card-control="details"]') ??
        pageRef.current?.querySelector('input[type="search"]')
      // A row in the closed list of archived ones cannot take it
      const shownElement =
        element?.closest('details:not([open])')?.querySelector('summary') ??
        element
      if (isHTMLElement(shownElement)) {
        focusWithoutJump(shownElement, isKeyboardUserRef.current)
      }
    },
    [pageRef],
  )

  useLayoutEffect(() => {
    const focused = focusedRef.current
    if (focused && document.activeElement === document.body) {
      focusCard(focused.repositoryId, focused.control)
    }
  }, [repositories, focusCard])

  return { rememberFocus, forgetFocus, focusCard }
}
