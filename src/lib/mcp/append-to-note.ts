import {
  createSlateValueFromText,
  extractAllText,
  notesAreTheSame,
  parseSlateValue,
  type SlateValue,
} from '@/lib/utils/slate-utils'

/**
 * Puts plain text at the end of a note, one paragraph for each line.
 *
 * What the note holds stays as it is, its formatting included. Called by the
 * MCP tool `append_project_note`.
 *
 * @param note - The stored note: the document of the editor, plain text from
 *   before the editor, or `null`.
 * @param text - The text to add.
 * @returns
 * - The new document
 * - `null` when the note ends with these lines already: an agent repeats a
 *   call whose answer got lost
 * @example
 * appendToNote('[{"type":"p","children":[{"text":"One"}]}]', 'Two')
 * // => [{ type: 'p', children: [{ text: 'One' }] }, { type: 'p', children: [{ text: 'Two' }] }]
 */
export function appendToNote(
  note: string | null,
  text: string,
): SlateValue | null {
  // A line can end the Windows way
  const added = createSlateValueFromText(text.replace(/\r\n?/g, '\n'))
  const saved = parseSlateValue(note)
  // The editor stores an empty note as one empty paragraph. A rule or a table
  // without text is no empty note
  if (notesAreTheSame(note ?? '', '')) return added

  const end = saved.slice(-added.length)
  const isThereAlready =
    end.every(({ type }) => type === 'p') &&
    extractAllText(end) === extractAllText(added)
  if (isThereAlready) return null
  return [...saved, ...added]
}
