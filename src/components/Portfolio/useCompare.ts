/**
 * useCompare Hook
 *
 * The repositories a user picks to see side by side.
 */

import { useCallback, useState } from 'react'

import type { PortfolioRepository } from '@/lib/portfolio/model'

/** Repositories that fit beside each other, also on a phone. */
const COMPARE_LIMIT = 3

interface UseCompareReturn {
  /** What is picked, in the order it was picked. */
  picked: readonly PortfolioRepository[]
  /** No other one can be picked. */
  isFull: boolean
  /** Picks a repository or lets it go. Never changes, so no card is drawn again for it. */
  setPicked: (repositoryId: number, isPicked: boolean) => void
  /** Lets all of them go. */
  clearPicked: () => void
}

/**
 * Holds what is picked for `Compare`.
 *
 * It is the state of the page: a search, a filter and a move leave it alone,
 * and it ends when the user leaves the page. Called once by
 * {@link FocusBoard}, which passes it on to {@link CompareCheckbox} and
 * {@link CompareBar}.
 *
 * @param repositories - Every repository the page knows, also those a search
 *   hides. One that is not among them any more is let go.
 * @returns See {@link UseCompareReturn}.
 * @example
 * const { picked, setPicked } = useCompare(repositories)
 * setPicked(42, true) // picked => [the repository with the id 42]
 */
export function useCompare(
  repositories: readonly PortfolioRepository[],
): UseCompareReturn {
  const [pickedIds, setPickedIds] = useState<readonly number[]>([])
  const picked = pickedIds.flatMap(
    (id) => repositories.find((repository) => repository.id === id) ?? [],
  )
  // It would take a place that no card shows as taken
  if (picked.length < pickedIds.length) {
    setPickedIds(picked.map(({ id }) => id))
  }

  const setPicked = useCallback(
    (repositoryId: number, isPicked: boolean): void =>
      setPickedIds((ids) => {
        const others = ids.filter((id) => id !== repositoryId)
        // Two quick presses can both see room for one
        return isPicked && others.length < COMPARE_LIMIT
          ? [...others, repositoryId]
          : others
      }),
    [],
  )
  const clearPicked = useCallback((): void => setPickedIds([]), [])

  return {
    picked,
    isFull: picked.length === COMPARE_LIMIT,
    setPicked,
    clearPicked,
  }
}

/**
 * Says how much of the room is taken, for {@link CompareBar}.
 *
 * @param pickedCount - Repositories picked.
 * @returns The text of the bar.
 * @example
 * describePicked(2) // => '2 of 3 picked'
 */
export function describePicked(pickedCount: number): string {
  return `${pickedCount} of ${COMPARE_LIMIT} picked`
}
