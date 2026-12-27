/**
 * How a repository is doing, read from its last push, its open work and what
 * the owner decided about it. The words here are what every page shows.
 */

import type { LastPush, PortfolioRepository, Stage } from './model'

/** A repository without a push for this long is asleep. */
const SLEEPING_AFTER_HOURS = 90 * 24

/** Stages in which somebody works on the repository, so a next step is due. */
const STAGES_IN_WORK: readonly Stage[] = ['Active', 'Polish', 'Waiting']

/** Stages that set a repository aside: its state asks nothing of the owner. */
const SET_ASIDE_STAGES: readonly Stage[] = [
  'Someday',
  'Paused',
  'Done',
  'Archived',
]

/**
 * The state of a repository in one word.
 *
 * - `Sleeping`: archived on GitHub, or no push in 90 days
 * - `Review`: something is open (see {@link listSignals})
 * - `Clear`: pushed to lately, and nothing is open
 * - `Unknown`: nothing is known to be open, and the counts are missing
 */
export type Health = 'Clear' | 'Review' | 'Sleeping' | 'Unknown'

/**
 * Whether nobody has pushed for 90 days. A repository without any push counts.
 *
 * Called by {@link listSignals}, {@link readHealth} and {@link isInView}.
 *
 * @param repository - The repository.
 * @returns `true` from 90 days on.
 * @example
 * isSleeping({ lastPush: { at: '2026-01-01T00:00:00Z', hoursAgo: 2160 } }) // => true
 * isSleeping({ lastPush: null }) // => true
 */
export function isSleeping({
  lastPush,
}: Pick<PortfolioRepository, 'lastPush'>): boolean {
  return lastPush === null || lastPush.hoursAgo >= SLEEPING_AFTER_HOURS
}

/**
 * Names what is open about a repository, for the owner to read.
 *
 * A count that has not arrived or could not be read adds no sentence.
 * Called by {@link readHealth}, {@link needsAttention}, the sort by attention
 * and {@link RepositoryDetailsPanel}.
 *
 * @param repository - The repository.
 * @returns One phrase for each signal, `[]` when nothing is open.
 * @example
 * listSignals(repository) // => ['2 open pull requests', 'No next action']
 */
export function listSignals(repository: PortfolioRepository): string[] {
  const { openWork, stage } = repository
  const signals: string[] = []
  if (repository.isArchivedOnGitHub) signals.push('Archived on GitHub')
  if (isSleeping(repository)) signals.push('No push in 90 days')
  if (openWork.status === 'known' && openWork.pullRequests > 0) {
    signals.push(count(openWork.pullRequests, 'open pull request'))
  }
  if (openWork.status === 'known' && openWork.issues > 0) {
    signals.push(count(openWork.issues, 'open issue'))
  }
  if (STAGES_IN_WORK.includes(stage) && repository.nextAction === '') {
    signals.push('No next action')
  }
  return signals
}

/**
 * Reads the state of a repository in one word. Called by
 * {@link RepositoryHealth}.
 *
 * @param repository - The repository.
 * @returns One {@link Health}.
 * @example
 * readHealth({ ...repository, openWork: { status: 'unavailable' } }) // => 'Unknown'
 */
export function readHealth(repository: PortfolioRepository): Health {
  if (repository.isArchivedOnGitHub || isSleeping(repository)) return 'Sleeping'
  if (listSignals(repository).length > 0) return 'Review'
  return repository.openWork.status === 'known' ? 'Clear' : 'Unknown'
}

/**
 * Whether the owner should look at a repository: something is open, and it
 * was not set aside (`Someday`, `Paused`, `Done`, `Archived`). A repository
 * without a stage is no reason of its own: the view Inbox lists those.
 *
 * Called by {@link isInView} and by the sort by attention.
 *
 * @param repository - The repository.
 * @returns Whether it belongs into the view Needs attention.
 * @example
 * needsAttention({ ...sleepingRepository, stage: 'Inbox' })  // => true
 * needsAttention({ ...sleepingRepository, stage: 'Paused' }) // => false
 */
export function needsAttention(repository: PortfolioRepository): boolean {
  return (
    !SET_ASIDE_STAGES.includes(repository.stage) &&
    listSignals(repository).length > 0
  )
}

/**
 * Says how long ago the last push was, without a calendar day: "today" is a
 * different day on the server and in the browser.
 *
 * Called by {@link RepositoryRow}, {@link FocusCard}, {@link CompareTable} and
 * {@link RepositoryDetailsPanel}.
 *
 * @param lastPush - The last push, `null` without one.
 * @returns The age in the largest unit that fits.
 * @example
 * describeLastPush({ at, hoursAgo: 0 })    // => 'Pushed <1h ago'
 * describeLastPush({ at, hoursAgo: 50 })   // => 'Pushed 2d ago'
 * describeLastPush({ at, hoursAgo: 9000 }) // => 'Pushed 1y ago'
 * describeLastPush(null)                   // => 'Never pushed'
 */
export function describeLastPush(lastPush: LastPush | null): string {
  if (lastPush === null) return 'Never pushed'
  const days = Math.floor(lastPush.hoursAgo / 24)
  if (lastPush.hoursAgo < 1) return 'Pushed <1h ago'
  if (days < 1) return `Pushed ${lastPush.hoursAgo}h ago`
  if (days < 60) return `Pushed ${days}d ago`
  if (days < 365) return `Pushed ${Math.floor(days / 30)}mo ago`
  return `Pushed ${Math.floor(days / 365)}y ago`
}

/** `1 open issue`, `2 open issues`. */
function count(amount: number, singular: string): string {
  return `${amount.toLocaleString('en-US')} ${singular}${amount === 1 ? '' : 's'}`
}
