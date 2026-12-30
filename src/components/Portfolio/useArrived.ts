/**
 * useArrived Hook
 *
 * An answer of GitHub that streams in behind a page over all boards.
 */

import { useEffect, useMemo, useState } from 'react'

/** An answer that has arrived, and whether it is the one of this page. */
export interface Arrived<Facts> {
  /** By GitHub's repository id. `null` until the first has arrived. */
  byId: Record<number, Facts> | null
  /**
   * `false` while the server sent the page again and its answer is still on
   * the way: the one of before stays on screen meanwhile.
   */
  isLatest: boolean
}

/**
 * Waits for an answer of GitHub that streams in behind the page. The counts,
 * the default branches and the facts of Vigil each have one, and none waits
 * for another.
 *
 * Called by {@link usePortfolio} and {@link VigilPage}.
 *
 * @param answer - What the server passed on without waiting for it.
 * @returns See {@link Arrived}. A stream that breaks off counts as an answer
 *   that names no repository.
 * @example
 * const { byId, isLatest } = useArrived(portfolio.openWorkById)
 */
export function useArrived<Facts>(
  answer: Promise<Record<number, Facts>>,
): Arrived<Facts> {
  const [arrived, setArrived] = useState<{
    source: Promise<Record<number, Facts>>
    byId: Record<number, Facts>
  } | null>(null)

  useEffect(() => {
    let isCurrent = true
    const show = (byId: Record<number, Facts>): void => {
      if (isCurrent) setArrived({ source: answer, byId })
    }
    // The stream can break off with the connection: then nothing was read.
    // Both handlers in one call: React's promise returns nothing from `then`
    void answer.then(show, () => show({}))
    return (): void => {
      isCurrent = false
    }
  }, [answer])

  const isLatest = arrived?.source === answer
  const byId = arrived?.byId ?? null
  return useMemo(() => ({ byId, isLatest }), [byId, isLatest])
}
