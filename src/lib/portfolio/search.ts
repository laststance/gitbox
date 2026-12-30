/**
 * Search and sort over the repositories of a page, in the browser: every
 * repository is on the page already.
 */

import { listSignals, needsAttention } from './health'
import { priorities, type PortfolioRepository } from './model'

/** The sort orders, in the order of the menu. `id` stands in the address. */
export const REPOSITORY_SORTS = [
  { id: 'recently-pushed', label: 'Recently pushed' },
  { id: 'oldest-push', label: 'Oldest push' },
  { id: 'needs-attention', label: 'Needs attention' },
  { id: 'priority', label: 'Priority' },
  { id: 'name', label: 'Name' },
] as const
export type RepositorySortId = (typeof REPOSITORY_SORTS)[number]['id']

/**
 * Finds the repositories that hold every word of a search, in any letter case.
 *
 * Looks at owner, name, description, language, topics, stage, next action and
 * the names of its boards. Called by {@link RepositoryInbox}, {@link FocusBoard}
 * and {@link ProjectCockpit}.
 *
 * @param repositories - What to search.
 * @param searchText - The words, separated by spaces.
 * @returns The matches in the given order; all of them for an empty search.
 * @example
 * searchRepositories(repositories, 'laststance react') // both words, in any field
 */
export function searchRepositories(
  repositories: readonly PortfolioRepository[],
  searchText: string,
): PortfolioRepository[] {
  return repositories.filter((repository) =>
    matchesSearch(searchText, [
      repository.fullName,
      repository.description,
      repository.language,
      ...repository.topics,
      repository.stage,
      repository.nextAction,
      ...repository.cards.map(({ boardName }) => boardName),
    ]),
  )
}

/**
 * Whether texts hold every word of a search, in any letter case. Called by
 * {@link searchRepositories}, and by {@link ProjectCockpit} for the cards
 * without a repository.
 *
 * @param searchText - The words, separated by spaces.
 * @param texts - Where to look. A word may stand in any of them.
 * @returns `true` when no word is missing, and for an empty search.
 * @example
 * matchesSearch('react last', ['laststance/nsx', 'React']) // => true
 */
export function matchesSearch(
  searchText: string,
  texts: readonly (string | null | undefined)[],
): boolean {
  const searchedText = texts.join('\n').toLowerCase()
  return searchText
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searchedText.includes(word))
}

/**
 * Sorts repositories. Equal ones are sorted by last push, then by name, so
 * the order is the same each time. One that nobody has pushed to stands last
 * in both orders of the last push.
 *
 * Called by {@link RepositoryInbox}, {@link FocusBoard} and
 * {@link ProjectCockpit}.
 *
 * @param repositories - What to sort. Left as it is.
 * @param sortId - One of {@link REPOSITORY_SORTS}.
 * @returns A sorted copy.
 * @example
 * sortRepositories(repositories, 'priority') // High, Normal, Low
 */
export function sortRepositories(
  repositories: readonly PortfolioRepository[],
  sortId: RepositorySortId,
): PortfolioRepository[] {
  const compare = COMPARE_BY_SORT[sortId]
  return repositories.toSorted(
    (left, right) =>
      compare(left, right) ||
      compareNewestPush(left, right) ||
      left.fullName.localeCompare(right.fullName, 'en'),
  )
}

type Compare = (left: PortfolioRepository, right: PortfolioRepository) => number

const COMPARE_BY_SORT: Record<RepositorySortId, Compare> = {
  'recently-pushed': compareNewestPush,
  'oldest-push': (left, right) =>
    // Without a push there is nothing old: those stay last here too
    left.lastPush && right.lastPush
      ? compareNewestPush(right, left)
      : compareNewestPush(left, right),
  'needs-attention': (left, right) =>
    toAttentionScore(right) - toAttentionScore(left),
  priority: (left, right) =>
    priorities.indexOf(left.priority) - priorities.indexOf(right.priority),
  name: (left, right) => left.name.localeCompare(right.name, 'en'),
}

function compareNewestPush(
  left: PortfolioRepository,
  right: PortfolioRepository,
): number {
  if (!left.lastPush || !right.lastPush) {
    return Number(!left.lastPush) - Number(!right.lastPush)
  }
  return Date.parse(right.lastPush.at) - Date.parse(left.lastPush.at)
}

/** More signals first; a repository that was set aside comes last. */
function toAttentionScore(repository: PortfolioRepository): number {
  return needsAttention(repository) ? listSignals(repository).length : 0
}
