/**
 * useRefreshWhenOutdated Hook
 *
 * Asks the server for a page over all boards again when what the page was sent
 * is known to be too old.
 */

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import type { PortfolioSave } from '@/lib/redux/slices/portfolioSlice'
import { useAppSelector } from '@/lib/redux/store'

/** `loadedAt` of every answer that was on the screen since the app was loaded. */
const shownLoads = new Set<number>()

/**
 * Loads the page anew in two cases. What it has stays on the screen
 * meanwhile.
 *
 * - Back or Forward brought it: Next.js shows it with the data it had before,
 *   and a card may have been added to a board or removed since, or its note
 *   changed there.
 * - A repository it was not sent got a stage. Only those that belong on Focus
 *   Board are sent, and a visit can begin before a save on Repository Inbox
 *   has landed. A new stage of one that was sent needs no loading:
 *   {@link usePortfolio} shows it.
 *
 * Called by {@link FocusBoard} and {@link ProjectCockpit}.
 *
 * @param portfolio - What the server sent.
 * @example
 * useRefreshWhenOutdated(portfolio)
 */
export function useRefreshWhenOutdated(portfolio: Portfolio): void {
  const router = useRouter()
  const { loadedAt } = portfolio
  /** The answer this visit shows. */
  const ownLoadRef = useRef<number | null>(null)
  const isMissingOne = useAppSelector((state) =>
    state.portfolio.saves.some((save) => isOfUnsentRepository(save, portfolio)),
  )

  useEffect(() => {
    // Shown before, and not by this visit: Back brought it
    const isRestored =
      shownLoads.has(loadedAt) && ownLoadRef.current !== loadedAt
    ownLoadRef.current = loadedAt
    shownLoads.add(loadedAt)
    // loadedAt: an answer that still misses one is asked for once more
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- no event of this page tells it: Back, or the answer to a save made on another page
    if (isRestored || isMissingOne) router.refresh()
  }, [isMissingOne, loadedAt, router])
}

/** Whether the server has stored a stage since, for a repository it did not send. */
function isOfUnsentRepository(
  { savedAt, change, repositoryIds }: PortfolioSave,
  { loadedAt, repositories }: Portfolio,
): boolean {
  return (
    savedAt !== null &&
    savedAt >= loadedAt &&
    change.stage !== undefined &&
    change.stage !== 'Inbox' &&
    repositoryIds.some(
      (savedId) => !repositories.some(({ id }) => id === savedId),
    )
  )
}
