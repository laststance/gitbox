/**
 * Unit Tests: isOverlayOpen()
 *
 * Z undoes a drag only while the page is the top layer. The sidebar that
 * lies over the page below 768px sets `inert` on `main`. Framer Motion 15
 * also sets `inert` on a card while that card animates out of a column.
 * Asking for every `[inert]` made Z do nothing after a drop, until the
 * exiting card left the document.
 *
 * @see src/lib/utils/is-overlay-open.ts
 */

import { afterEach, describe, expect, test } from 'vitest'

import { isOverlayOpen } from '@/lib/utils/is-overlay-open'

/** Nodes a test put on the document; removed after it. */
const mounted: HTMLElement[] = []

/**
 * Puts an element on the document for the length of one test.
 *
 * @param element - Node `isOverlayOpen` should see.
 * @returns The same node.
 */
function mount(element: HTMLElement): HTMLElement {
  document.body.append(element)
  mounted.push(element)
  return element
}

describe('isOverlayOpen()', () => {
  afterEach(() => {
    for (const element of mounted) {
      element.remove()
    }
    mounted.length = 0
  })

  // Value: protects=Z still undoes a drag while a card is animating out of its old column; fails_when=any inert node is treated as a layer over the page; why_new=Framer Motion 15 marks an exiting card inert, and that card is not the page the sidebar sets aside; seam=none; no_claim=that Motion sets the attribute (the refused-undo E2E drags a card and presses Z)
  test('stays false while a card wrapper is inert', () => {
    // Arrange: the wrapper Framer Motion leaves inert during a card exit
    const exitingCard = document.createElement('div')
    exitingCard.setAttribute('inert', '')
    mount(exitingCard)

    // Act
    const overlayOpen = isOverlayOpen()

    // Assert
    expect(overlayOpen).toBe(false)
  })

  // Value: protects=Z does nothing while the sidebar lies over the page below 768px; fails_when=the covered page is no longer recognised; why_new=the sidebar has no role of a layer, it sets main aside with inert; seam=none; no_claim=that the sidebar sets the attribute (Sidebar.narrow-viewport.test.tsx)
  test('is true while main is inert', () => {
    // Arrange: the page as the opened sidebar leaves it on a phone
    const page = document.createElement('main')
    page.setAttribute('inert', '')
    mount(page)

    // Act
    const overlayOpen = isOverlayOpen()

    // Assert
    expect(overlayOpen).toBe(true)
  })

  // Value: protects=Z does nothing while a dialog is open; fails_when=a Radix layer is no longer recognised by its role; why_new=the inert check is narrower now, and the role check must still stand; seam=none; no_claim=that a dialog of the app has that role
  test('is true while a dialog is open', () => {
    // Arrange
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    mount(dialog)

    // Act
    const overlayOpen = isOverlayOpen()

    // Assert
    expect(overlayOpen).toBe(true)
  })
})
