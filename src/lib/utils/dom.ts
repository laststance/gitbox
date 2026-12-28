/**
 * DOM Element Type Guards
 *
 * Type-safe utilities for narrowing unknown DOM elements.
 */

/**
 * Check if an unknown value is an HTMLElement.
 * @param element - The value to check
 * @returns True if element is an HTMLElement
 * @example
 * const el = document.activeElement
 * if (isHTMLElement(el)) {
 *   el.focus() // TypeScript knows el is HTMLElement
 * }
 */
export function isHTMLElement(element: unknown): element is HTMLElement {
  return element instanceof HTMLElement
}
