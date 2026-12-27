import type { ProjectLink } from '@/lib/actions/project-info-core'
import { noteSchema } from '@/lib/validations/project-info'

import { addSavedTextToTyped, notesAreTheSame } from './slate-utils'

/** The note of a repository and its links, as the note dialog edits them. */
export interface NoteAndLinks {
  /** Slate JSON, or plain text from before the editor. */
  note: string
  links: ProjectLink[]
}

/**
 * Brings what the user made of a note together with what was saved since.
 *
 * Another tab or an AI agent can save the note of a repository while its
 * dialog is open or a draft of it waits. Called by the server for a save
 * ({@link upsertProjectInfoCore}) and by the dialog for a draft it opens
 * ({@link useNoteModalDraft}), so both decide the same.
 *
 * Links never conflict: what the user added and removed is applied to the
 * saved ones.
 *
 * @param versions.base - What was saved when the user began.
 * @param versions.typed - What the user made of it.
 * @param versions.saved - What is saved now.
 * @returns The links, and the note:
 * - the typed one when the saved note did not change
 * - the saved one when the user did not change the note, or saved the same
 * - the typed one with what was added to the end of the saved note
 * - `null` when both changed in another way, or the two are too long together:
 *   nobody but the user can choose
 * @example
 * mergeNoteEdits({
 *   base: { note: 'One', links: [] },
 *   typed: { note: 'One, typed', links: [] },
 *   saved: { note: 'Two', links: [docs] },
 * }) // => { note: null, links: [docs] }
 */
export function mergeNoteEdits(versions: {
  base: NoteAndLinks
  typed: NoteAndLinks
  saved: NoteAndLinks
}): { note: string | null; links: ProjectLink[] } {
  const { base, typed, saved } = versions
  return {
    note: mergeNote(base.note, typed.note, saved.note),
    links: mergeLinks(base.links, typed.links, saved.links),
  }
}

function mergeNote(base: string, typed: string, saved: string): string | null {
  if (notesAreTheSame(base, saved)) return typed
  if (notesAreTheSame(base, typed) || notesAreTheSame(typed, saved)) {
    return saved
  }
  const both = addSavedTextToTyped(base, typed, saved)
  return both !== null && noteSchema.safeParse(both).success ? both : null
}

function mergeLinks(
  base: ProjectLink[],
  typed: ProjectLink[],
  saved: ProjectLink[],
): ProjectLink[] {
  // The order of the user, when nobody else changed the list
  if (linksAreTheSame(base, saved)) return typed
  const kept = saved.filter(
    (link) => !hasLink(base, link) || hasLink(typed, link),
  )
  const added = typed.filter(
    (link) => !hasLink(base, link) && !hasLink(kept, link),
  )
  return [...kept, ...added]
}

function hasLink(links: ProjectLink[], { type, url }: ProjectLink): boolean {
  return links.some((link) => link.type === type && link.url === url)
}

/** Whether two lists hold the same links in the same order. */
export function linksAreTheSame(
  left: ProjectLink[],
  right: ProjectLink[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      ({ type, url }, index) =>
        type === right[index]?.type && url === right[index]?.url,
    )
  )
}
