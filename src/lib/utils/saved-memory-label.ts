import type { SavedRepositoryMemory } from '@/lib/actions/saved-repository-memories'

/**
 * Names what a repository on no board brings back when it is added again.
 *
 * Shown in the Add Repositories picker beside the stars and the language of
 * the repository (issue #216). Only the parts that exist are named, in the
 * order of the Note dialog.
 *
 * @param memory - What is saved for the repository.
 * @returns `Saved: ` and the saved parts joined by commas.
 * @example
 * formatSavedMemoryLabel({ identifier: 'a/b', hasNote: true, linkCount: 3, hasComment: true })
 * // => 'Saved: note, 3 links, comment'
 * formatSavedMemoryLabel({ identifier: 'a/b', hasNote: false, linkCount: 1, hasComment: false })
 * // => 'Saved: 1 link'
 */
export function formatSavedMemoryLabel(memory: SavedRepositoryMemory): string {
  const savedParts: string[] = []
  if (memory.hasNote) savedParts.push('note')
  // "1 link", "2 links"
  if (memory.linkCount > 0) {
    savedParts.push(
      `${memory.linkCount} ${memory.linkCount === 1 ? 'link' : 'links'}`,
    )
  }
  if (memory.hasComment) savedParts.push('comment')
  return `Saved: ${savedParts.join(', ')}`
}

/**
 * Prepares the marks of the picker, to ask for the one of a repository.
 *
 * What is saved belongs to the repository with its GitHub id. The name can be
 * out of date, or belong to another repository by now, so it is asked for only
 * when no id is saved. Called by {@link AddRepositoryCombobox}.
 *
 * @param memories - What is saved for repositories without a card.
 * @returns A function from a repository to its mark, `undefined` without one.
 * @example
 * const findLabel = indexSavedMemoryLabels([{ identifier: 'a/old', githubRepoId: 7, hasNote: true, linkCount: 0, hasComment: false }])
 * findLabel({ id: 7, full_name: 'a/new' }) // => 'Saved: note'
 * findLabel({ id: 9, full_name: 'a/old' }) // => undefined
 */
export function indexSavedMemoryLabels(
  memories: readonly SavedRepositoryMemory[],
): (repository: { id: number; full_name: string }) => string | undefined {
  const labels = new Map<number | string, string>()
  for (const memory of memories) {
    labels.set(
      memory.githubRepoId ?? memory.identifier,
      formatSavedMemoryLabel(memory),
    )
  }
  return ({ id, full_name }) =>
    labels.get(id) ?? labels.get(full_name.toLowerCase())
}
