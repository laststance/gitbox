/**
 * Reads what the page `/vigil` shows: the repositories of the user and, in an
 * answer of its own, what GitHub says about their builds, commits and visitors.
 */

import { getGitHubToken } from '@/lib/github/github-api'
import { readVigilFacts } from '@/lib/github/vigil-facts'

import {
  loadPortfolio,
  type Portfolio,
  type PortfolioLoad,
} from './load-portfolio'
import { isOnVigil, type VigilFactsById } from './vigil'

/** How reading the page ended: as {@link PortfolioLoad}, with the facts. */
export type VigilLoad =
  | {
      status: 'ready'
      portfolio: Portfolio
      /** Settles seconds later and never rejects. */
      factsById: Promise<VigilFactsById>
    }
  | Exclude<PortfolioLoad, { status: 'ready' }>

/**
 * Loads the repositories of the signed-in user that are neither forks nor
 * archived on GitHub, and starts to ask GitHub about them.
 *
 * The facts take seconds and are not awaited: pass the promise on as it is.
 * Those of a repository that was set aside are asked for too, because a new
 * stage can bring it back into a lane while the page is open.
 *
 * Called by the page `/vigil`.
 *
 * @returns See {@link VigilLoad}.
 * @throws As {@link loadPortfolio} does.
 * @example
 * const load = await loadVigil()
 * if (load.status === 'ready') load.portfolio.repositories.length // => 224
 */
export async function loadVigil(): Promise<VigilLoad> {
  const load = await loadPortfolio()
  if (load.status !== 'ready') return load
  const token = await getGitHubToken()
  if (!token) return { status: 'sign-in-needed' }

  const { portfolio, nodeIdById } = load
  const repositories = portfolio.repositories.filter(isOnVigil)
  return {
    status: 'ready',
    portfolio: { ...portfolio, repositories },
    factsById: readVigilFacts(
      token,
      repositories.map(({ id }) => ({ id, nodeId: nodeIdById[id] })),
      portfolio.loadedAt,
    ),
  }
}
