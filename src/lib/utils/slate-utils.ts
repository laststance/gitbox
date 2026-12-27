/**
 * Slate/Plate Editor Utility Functions
 *
 * Provides conversion utilities between Slate JSON format and plain text,
 * with backward compatibility for legacy plain text storage.
 */

import { destr } from 'destr'
import type { Descendant, Element, Text, Value } from 'platejs'

/**
 * Slate value type representing the document structure.
 * At the root level, this is always an array of elements (not text nodes).
 * This matches Plate's Value type expectation.
 */
export type SlateValue = Value

/**
 * Default empty paragraph for initializing empty editor state.
 * Uses 'p' as the paragraph type per Plate conventions.
 */
const EMPTY_PARAGRAPH: Element = {
  type: 'p',
  children: [{ text: '' }],
}

/**
 * Parse stored data into Slate value format.
 * Handles both JSON (new format) and plain text (legacy format).
 *
 * @param data - Raw string from database (JSON or plain text)
 * @returns Slate-compatible document value
 * @example
 * parseSlateValue(null)
 * // => [{ type: 'p', children: [{ text: '' }] }]
 *
 * parseSlateValue('Hello\nWorld')
 * // => [{ type: 'p', children: [{ text: 'Hello' }] },
 * //     { type: 'p', children: [{ text: 'World' }] }]
 *
 * parseSlateValue('[{"type":"p","children":[{"text":"Test"}]}]')
 * // => [{ type: 'p', children: [{ text: 'Test' }] }]
 */
export function parseSlateValue(data: string | null | undefined): SlateValue {
  // Empty or null returns default empty paragraph
  if (!data || data.trim() === '') {
    return [EMPTY_PARAGRAPH]
  }

  const trimmed = data.trim()

  // Attempt safe parse if it looks like JSON array
  if (trimmed.startsWith('[')) {
    const parsed = destr<SlateValue>(trimmed)

    // A document is a list of nodes. `["todo"]` is a list too, and somebody's
    // plain text: every reader of a node would throw on it
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((node) => typeof node === 'object' && node !== null)
    ) {
      return parsed
    }
  }

  // Legacy plain text: convert each line to a paragraph
  const lines = data.split('\n')
  return lines.map((line) => ({
    type: 'p',
    children: [{ text: line }],
  }))
}

/**
 * Serialize Slate value to JSON string for database storage.
 *
 * @param value - Slate document value
 * @returns JSON string representation
 * @example
 * serializeSlateValue([{ type: 'p', children: [{ text: 'Hello' }] }])
 * // => '[{"type":"p","children":[{"text":"Hello"}]}]'
 */
export function serializeSlateValue(value: SlateValue): string {
  return JSON.stringify(value)
}

/**
 * Whether two stored notes are the same document.
 *
 * The note editor reports its first value as a change, and that value is
 * the saved note with editor ids added. Opening a note would otherwise
 * store that report as a draft. Ids are ignored; the text and the marks
 * are not.
 *
 * Called by {@link useNoteModalDraft} before it stores a draft and when it
 * decides whether the dialog is dirty.
 *
 * @param left - A note as stored, plain text or Slate JSON.
 * @param right - The other note, in either of those forms.
 * @returns True when both parse to the same document once ids are dropped.
 * @example
 * notesAreTheSame('', '[{"id":"n1","type":"p","children":[{"text":""}]}]')
 * // => true
 */
export function notesAreTheSame(left: string, right: string): boolean {
  return (
    JSON.stringify(documentWithoutIds(parseSlateValue(left))) ===
    JSON.stringify(documentWithoutIds(parseSlateValue(right)))
  )
}

/**
 * Puts text that was added to the end of a saved note after what the user
 * typed, when that is all that changed in the saved note.
 *
 * An AI agent adds text to a note while the user has typed another version and
 * not saved it. Called by {@link useNoteModalDraft} when the dialog opens.
 *
 * @param base - The saved note the user started from.
 * @param typed - What the user made of it.
 * @param saved - The saved note now. All three are plain text or Slate JSON.
 * @returns
 * - The typed note with the added blocks after it. A block that was typed and
 *   added too, in the same place, is there once
 * - The saved note when it begins with the typed one
 * - `null` when the saved note changed in another way
 * @example
 * addSavedTextToTyped('One', 'One, typed', 'One\nTwo')
 * // => '[{"type":"p","children":[{"text":"One, typed"}]},{"type":"p","children":[{"text":"Two"}]}]'
 * addSavedTextToTyped('One', 'One, typed', 'Two') // => null
 */
export function addSavedTextToTyped(
  base: string,
  typed: string,
  saved: string,
): string | null {
  const baseBlocks = toBlocks(base)
  const typedBlocks = toBlocks(typed)
  const savedBlocks = toBlocks(saved)
  if (countSharedBlocks(baseBlocks, savedBlocks) < baseBlocks.length) {
    // The typed text can be saved already, with text after it: a save whose
    // answer got lost
    const isSavedAlready =
      typedBlocks.length > 0 &&
      countSharedBlocks(typedBlocks, savedBlocks) === typedBlocks.length
    return isSavedAlready ? saved : null
  }

  const added = savedBlocks.slice(baseBlocks.length)
  if (added.length === 0) return typed
  // Text the user only added to can hold what was saved since already
  const isOnlyLonger =
    countSharedBlocks(baseBlocks, typedBlocks) === baseBlocks.length
  const alreadyTyped = isOnlyLonger
    ? countSharedBlocks(typedBlocks.slice(baseBlocks.length), added)
    : 0
  return serializeSlateValue([...typedBlocks, ...added.slice(alreadyTyped)])
}

/** The blocks of a note. The empty paragraph of an empty note is none. */
function toBlocks(note: string): SlateValue {
  return notesAreTheSame(note, '') ? [] : parseSlateValue(note)
}

/** How many blocks two notes have in common from the start. */
function countSharedBlocks(left: SlateValue, right: SlateValue): number {
  const difference = left.findIndex(
    (block, index) =>
      JSON.stringify(documentWithoutIds(block)) !==
      JSON.stringify(documentWithoutIds(right[index])),
  )
  return difference === -1 ? left.length : difference
}

/**
 * Drops editor ids and sorts keys so two serializations of one document match.
 *
 * Plate puts an id on the node it reports. The saved note has none.
 */
function documentWithoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(documentWithoutIds)
  if (typeof value === 'object' && value !== null) {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      // The id is the editor's, not part of the note
      if (key === 'id') continue
      sorted[key] = documentWithoutIds((value as Record<string, unknown>)[key])
    }
    return sorted
  }
  return value
}

/**
 * Type guard to check if a node is a text node.
 *
 * @param node - Slate node to check
 * @returns True if node is a text node
 */
function isTextNode(node: Element | Descendant): node is Text {
  return 'text' in node && typeof (node as Text).text === 'string'
}

/**
 * Recursively extract all text content from a Slate node.
 *
 * @param node - Slate node (element or text)
 * @returns Plain text content of the node
 */
function extractTextFromNode(node: Element | Descendant): string {
  if (isTextNode(node)) {
    return node.text
  }

  // Element node: recursively extract from children
  const element = node
  if (Array.isArray(element.children)) {
    return element.children.map(extractTextFromNode).join('')
  }

  return ''
}

/**
 * Extract all plain text from a Slate value.
 * Joins block elements with newlines.
 *
 * @param value - Slate document value
 * @returns Plain text representation
 * @example
 * extractAllText([
 *   { type: 'p', children: [{ text: 'Hello' }] },
 *   { type: 'p', children: [{ text: 'World' }] }
 * ])
 * // => 'Hello\nWorld'
 */
export function extractAllText(value: SlateValue): string {
  return value.map(extractTextFromNode).join('\n')
}

/**
 * Get the character count of all text in a Slate value.
 * Used for validation (e.g., max length checks).
 *
 * @param value - Slate document value
 * @returns Total character count (excluding formatting)
 * @example
 * getSlateTextLength([
 *   { type: 'p', children: [{ text: 'Hello' }] },
 *   { type: 'h1', children: [{ text: 'Title' }] }
 * ])
 * // => 10 (5 + 5, newlines not counted in this calculation)
 */
export function getSlateTextLength(value: SlateValue): number {
  return value.reduce((total, node) => {
    return total + extractTextFromNode(node).length
  }, 0)
}

/**
 * Check if the Slate value represents an empty document.
 * An empty document has no meaningful text content.
 *
 * @param value - Slate document value
 * @returns True if document is empty or contains only whitespace
 * @example
 * isSlateValueEmpty([{ type: 'p', children: [{ text: '' }] }])
 * // => true
 *
 * isSlateValueEmpty([{ type: 'p', children: [{ text: 'Hi' }] }])
 * // => false
 */
export function isSlateValueEmpty(value: SlateValue): boolean {
  if (!value || value.length === 0) return true

  const text = extractAllText(value).trim()
  return text === ''
}

/**
 * Create a simple Slate value from plain text.
 * Useful for programmatic content creation.
 *
 * @param text - Plain text to convert
 * @returns Slate value with paragraphs for each line
 * @example
 * createSlateValueFromText('Hello\nWorld')
 * // => [{ type: 'p', children: [{ text: 'Hello' }] },
 * //     { type: 'p', children: [{ text: 'World' }] }]
 */
export function createSlateValueFromText(text: string): SlateValue {
  if (!text || text.trim() === '') {
    return [EMPTY_PARAGRAPH]
  }

  return text.split('\n').map((line) => ({
    type: 'p',
    children: [{ text: line }],
  }))
}
