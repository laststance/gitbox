/**
 * Finds the cards that already hold a GitHub repository.
 *
 * A confirmed GitHub id wins over `owner/name`, so a rename or a transfer
 * still finds the card. Called by the Add Repositories picker, by
 * {@link splitRequestedRepos} and by the list of boards a card can move to.
 */

export interface PlacementIdentity {
  /** Lowercase `owner/name`. */
  identifier: string
  /** GitHub repository id, once the API has confirmed it. */
  githubRepoId?: number | null
}

export interface RepositoryIdentity {
  /** Lowercase `owner/name` of the repository being looked up. */
  identifier: string
  /** GitHub repository id, when this side of the comparison has one. */
  githubId?: number | null
}

/** The cards of a user by name and by confirmed GitHub id, in one order. */
export interface PlacementIndexes<Placement extends PlacementIdentity> {
  byIdentifier: Map<string, Placement[]>
  byGitHubId: Map<number, Placement[]>
  /** Where each card stands in the list the maps were built from. */
  placeOf: Map<Placement, number>
}

/**
 * Indexes placements once so each repository is classified without scanning
 * the list again.
 *
 * @param placements - Cards the user already has.
 * @returns Maps from lowercase `owner/name` and from a confirmed GitHub id to
 *   every card that has it: a repository can be on several boards.
 * @example
 * indexBoardPlacements([{ identifier: 'a/b', githubRepoId: 7, boardId: 'b', boardName: 'Work', cardId: 'c' }])
 */
export function indexBoardPlacements<Placement extends PlacementIdentity>(
  placements: readonly Placement[],
): PlacementIndexes<Placement> {
  const byIdentifier = new Map<string, Placement[]>()
  const byGitHubId = new Map<number, Placement[]>()
  for (const placement of placements) {
    const namesakes = byIdentifier.get(placement.identifier) ?? []
    byIdentifier.set(placement.identifier, [...namesakes, placement])
    // Null means the id is not confirmed yet, so the name is the only key
    if (typeof placement.githubRepoId === 'number') {
      const others = byGitHubId.get(placement.githubRepoId) ?? []
      byGitHubId.set(placement.githubRepoId, [...others, placement])
    }
  }
  return {
    byIdentifier,
    byGitHubId,
    placeOf: new Map(placements.map((placement, place) => [placement, place])),
  }
}

/**
 * Resolves one repository against indexes from {@link indexBoardPlacements}.
 *
 * @param indexes - The maps that function built.
 * @param repository - The repository being classified.
 * @returns Every card of the repository, in the order of the indexed list. By
 *   its confirmed GitHub id, and by name for a card that has no id yet. A card
 *   with a different confirmed id is a different repository that used to have
 *   this name. A repository without an id is looked up by name alone.
 * @example
 * findIndexedPlacements(indexBoardPlacements([]), { identifier: 'a/b' })
 * // => []
 */
export function findIndexedPlacements<Placement extends PlacementIdentity>(
  indexes: PlacementIndexes<Placement>,
  repository: RepositoryIdentity,
): Placement[] {
  const namesakes = indexes.byIdentifier.get(repository.identifier) ?? []
  if (typeof repository.githubId !== 'number') return namesakes

  const placeOf = (placement: Placement): number =>
    indexes.placeOf.get(placement) ?? 0
  return [
    ...(indexes.byGitHubId.get(repository.githubId) ?? []),
    // The name may belong to a card whose id is not confirmed yet
    ...namesakes.filter(({ githubRepoId }) => typeof githubRepoId !== 'number'),
  ].sort((first, second) => placeOf(first) - placeOf(second))
}
