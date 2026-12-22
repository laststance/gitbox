/**
 * useServerValuesByCard Hook
 *
 * One value per card that the server sends and this tab changes: the comments
 * and the v1 plans of a board. The board page is not rebuilt when the board
 * is fetched again, so the values live in hook state, and every copy the
 * server sends has to be taken over without undoing what this tab changed.
 */

import { useCallback, useState } from 'react'

import { adoptFetchedCardValues } from '@/lib/utils/adopt-fetched-board-details'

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
   * Values of a refetch that was applied, `null` until then. The same object
   * until the next applied fetch. A value that still matches the last copy
   * taken from the server stays as this tab shows it, so a read from before a
   * save does not undo the save. A value that differs is shown.
   */
  fetchedValues: Record<string, Value> | null
  /** Whether two values show the same. */
  isSame: (left: Value, right: Value) => boolean
  /**
   * What the board shows when a fetched value differs from the last copy.
   * Left out, the fetched value. A value of several parts that are saved on
   * their own takes only the parts that differ, so a part changed on this tab
   * stays. Pass a function from outside the component.
   */
  mergeFetched?: (onScreen: Value, lastCopy: Value, fetched: Value) => Value
}

interface UseServerValuesByCardReturn<Value> {
  /** What the board shows: card id → value. */
  values: Record<string, Value>
  /** Changes the value of one card on screen. */
  setValue: (
    cardId: string,
    update: (current: Value | undefined) => Value,
  ) => void
  /**
   * The value on screen is known to be out of date: the next fetch is shown
   * whatever it holds, also when it matches the last copy.
   */
  forgetServerCopy: (cardId: string) => void
}

/**
 * Holds one value per card and follows the server without losing what this
 * tab changed. Called by {@link useCommentState} and {@link useV1PlanState}.
 *
 * @param params - See {@link UseServerValuesByCardParams}.
 * @returns The values on screen and the two ways to change them.
 * @example
 * const { values, setValue } = useServerValuesByCard({
 *   initialValues: initialComments,
 *   fetchedValues: fetchedComments,
 *   isSame: isSameComment,
 * })
 * setValue('card-1', () => ({ comment: 'edited', color: 'blue' }))
 */
export function useServerValuesByCard<Value>(
  params: UseServerValuesByCardParams<Value>,
): UseServerValuesByCardReturn<Value> {
  const { initialValues, fetchedValues, isSame, mergeFetched } = params

  const [values, setValues] = useState(initialValues)
  const [adoptedValues, setAdoptedValues] = useState(initialValues)
  // The last values taken from the server. A change on this tab moves
  // `values` and leaves this, so a fetch that still has it does not undo the
  // change.
  const [baseline, setBaseline] = useState(initialValues)
  const [seenFetchedValues, setSeenFetchedValues] = useState<Record<
    string,
    Value
  > | null>(null)

  let nextValues = values
  let nextBaseline = baseline

  // The prop changed (a repository was added again): adopt the cards this
  // state has not seen, during render, as React recommends for state that
  // follows a prop. A card already here keeps what the user did to it.
  if (initialValues !== adoptedValues) {
    setAdoptedValues(initialValues)
    nextValues = addUnseenValues(values, initialValues)
    nextBaseline = addUnseenValues(baseline, initialValues)
    if (nextValues !== values) setValues(nextValues)
    if (nextBaseline !== baseline) setBaseline(nextBaseline)
  }

  // A refetch was applied. Take the values that differ from the last server
  // copy, and leave one that copy still has so a change on this tab stays.
  if (fetchedValues !== null && fetchedValues !== seenFetchedValues) {
    setSeenFetchedValues(fetchedValues)
    const adopted = adoptFetchedCardValues(
      nextValues,
      nextBaseline,
      fetchedValues,
      isSame,
      mergeFetched,
    )
    if (adopted.screen !== nextValues) setValues(adopted.screen)
    if (adopted.baseline !== nextBaseline) setBaseline(adopted.baseline)
  }

  const setValue = useCallback(
    (cardId: string, update: (current: Value | undefined) => Value): void => {
      setValues((previous) => ({
        ...previous,
        [cardId]: update(previous[cardId]),
      }))
    },
    [],
  )

  const forgetServerCopy = useCallback((cardId: string): void => {
    setBaseline(({ [cardId]: _forgotten, ...others }) => others)
  }, [])

  return { values, setValue, forgetServerCopy }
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
