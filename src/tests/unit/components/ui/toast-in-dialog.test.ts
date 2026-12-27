/**
 * Unit Tests: what a modal dialog leaves to a toast above it
 *
 * Radix tells a dialog about a press outside and about Escape, and closes it
 * unless somebody objects. These tests pin which events the caller of a dialog
 * hears of, and which it never sees. That a toast can be pressed and reached
 * in a browser is in e2e/logged-in/toast-over-dialog.spec.ts.
 *
 * @see src/components/ui/toast-in-dialog.tsx
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { exceptOnToasts } from '@/components/ui/toast-in-dialog'

/** Puts a page with one toast and its button into the document. */
function drawPageWithToast(): { page: HTMLElement; undo: HTMLElement } {
  document.body.innerHTML = `
    <main><button id="page-button">Page</button></main>
    <div id="toaster"><ol><li><button id="undo">Undo</button></li></ol></div>
  `
  const page = document.getElementById('page-button')
  const undo = document.getElementById('undo')
  if (!page || !undo) throw new Error('The page was not drawn')
  return { page, undo }
}

/** Sends an event from an element and hands it to the guarded handler. */
function send(
  type: string,
  target: HTMLElement,
  handler: (event: Event) => void,
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true })
  target.addEventListener(type, exceptOnToasts(handler), { once: true })
  target.dispatchEvent(event)
  return event
}

describe('a dialog with a toast above it', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })
  afterEach(() => {
    document.body.replaceChildren()
  })

  test('a press on a toast is stopped before the dialog closes, and its caller hears nothing', () => {
    // Arrange
    const { undo } = drawPageWithToast()
    const handler = vi.fn()

    // Act
    const event = send('pointerdown', undo, handler)

    // Assert
    expect(event.defaultPrevented).toBe(true)
    expect(handler).not.toHaveBeenCalled()
  })

  // Value: protects=Enter in a field of a dialog does not close it after a toast was swiped away; fails_when=a toast that has left counts as the page: Radix tells of a touch with the next click, which can come much later; why_new=every other target is on the page; seam=the element is taken away by hand; no_claim=what Radix does, which toast-over-dialog.spec.ts shows
  test('a press on a toast that has left since is none on the page either', () => {
    // Arrange
    const { undo } = drawPageWithToast()
    const handler = vi.fn()
    document.getElementById('toaster')?.replaceChildren()

    // Act
    const event = send('pointerdown', undo, handler)

    // Assert
    expect(event.defaultPrevented).toBe(true)
    expect(handler).not.toHaveBeenCalled()
  })

  test('a press on the page still closes the dialog, unless its caller objects', () => {
    // Arrange
    const { page } = drawPageWithToast()
    const handler = vi.fn()

    // Act
    const event = send('pointerdown', page, handler)

    // Assert
    expect(event.defaultPrevented).toBe(false)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  test('Escape on a toast takes the focus off it and leaves the dialog open', () => {
    // Arrange
    const { undo } = drawPageWithToast()
    undo.focus()

    // Act
    const event = send('keydown', undo, vi.fn())

    // Assert: Sonner gives the focus back to where it was, once it is off
    expect(event.defaultPrevented).toBe(true)
    expect(undo).not.toHaveFocus()
  })

  test('works on a page without a toaster', () => {
    // Arrange
    const { page } = drawPageWithToast()
    document.getElementById('toaster')?.remove()
    const handler = vi.fn()

    // Act
    const event = send('keydown', page, handler)

    // Assert
    expect(event.defaultPrevented).toBe(false)
    expect(handler).toHaveBeenCalledTimes(1)
  })
})
