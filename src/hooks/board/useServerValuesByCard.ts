/**
 * useServerValuesByCard Hook
 *
 * One value per card that the server sends and this tab changes: the comments
 * and the v1 plans of a board. The board page is not rebuilt when the board
 * is fetched again, so the values live in hook state and follow each fetch.
 */

import { useCallback, useState } from 'react'

interface UseServerValuesByCardParams<Value> {
  /**
   * Values the page was sent with, plus those that repositories added on this
   * page brought back (issue #216). A card id that appears here later is
   * adopted; entries already in the state keep their local changes. A new
   * object is compared by identity during render, so pass the same object
   * until it changes (a fresh `{}` each render never settles).
   */
  initialValues: Record<string, Value>
  /**
   * Values of a refetch that was applied, one per card of the board, `null`
   * until then. The same object until the next applied fetch.
   */
  fetchedValues: Record<string, Value> | null
}

interface UseServerValuesByCardReturn<Value> {
  /** What the board shows: card id → value. */
  values: Record<string, Value>
  /** Changes the value of one card on screen. */
  setValue: (
    cardId: string,
    update: (current: Value | undefined) => Value,
  ) => void
}

/**
 * Holds one value per card and follows the server. Called by
 * {@link useCommentState} and {@link useV1PlanState}.
 *
 * A fetch that was applied replaces every value. It cannot undo a change of
 * this tab, because {@link useBoardServerSync} applies none that was sent
 * before a save, or that lands while one is on its way. That holds only for
 * saves sent inside {@link trackBoardWrite}: a hook that saves its values in
 * another way must not use this one.
 *
 * @param params - See {@link UseServerValuesByCardParams}.
 * @returns The values on screen and the way to change one.
 * @example
 * const { values, setValue } = useServerValuesByCard({
 *   initialValues: initialComments,
 *   fetchedValues: fetchedComments,
 * })
 * setValue('card-1', () => ({ comment: 'edited', color: 'blue' }))
 */
export function useServerValuesByCard<Value>(
  params: UseServerValuesByCardParams<Value>,
): UseServerValuesByCardReturn<Value> {
  const { initialValues, fetchedValues } = params

  const [values, setValues] = useState(initialValues)
  const [adoptedValues, setAdoptedValues] = useState(initialValues)
  const [seenFetchedValues, setSeenFetchedValues] = useState<Record<
    string,
    Value
  > | null>(null)

  let nextValues = values

  // A refetch was applied: it is newer than every value here
  if (fetchedValues !== null && fetchedValues !== seenFetchedValues) {
    setSeenFetchedValues(fetchedValues)
    nextValues = fetchedValues
  }

  // The prop changed (a repository was added again): adopt the cards this
  // state has not seen, during render, as React recommends for state that
  // follows a prop. A card already here keeps what the user did to it.
  if (initialValues !== adoptedValues) {
    setAdoptedValues(initialValues)
    nextValues = addUnseenValues(nextValues, initialValues)
  }

  if (nextValues !== values) setValues(nextValues)

  const setValue = useCallback(
    (cardId: string, update: (current: Value | undefined) => Value): void => {
      setValues((previous) => ({
        ...previous,
        [cardId]: update(previous[cardId]),
      }))
    },
    [],
  )

  return { values, setValue }
}

/**
 * Add the values of cards that a map does not hold yet.
 *
 * @param current - The values the board shows now.
 * @param incoming - Values from the server or from an add.
 * @returns `current` with every card id of `incoming` it lacked; `current`
 *   itself when nothing is new, so React skips the re-render.
 * @example
 * addUnseenValues({ a: x }, { a: y, b: z }) // => { a: x, b: z }
 */
function addUnseenValues<Value>(
  current: Record<string, Value>,
  incoming: Record<string, Value>,
): Record<string, Value> {
  const unseenEntries = Object.entries(incoming).filter(
    ([cardId]) => !(cardId in current),
  )
  if (unseenEntries.length === 0) return current
  return { ...current, ...Object.fromEntries(unseenEntries) }
}
