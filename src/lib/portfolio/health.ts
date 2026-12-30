/**
 * How a repository is doing, read from its last push, its open work, its
 * default branch and what the owner decided about it. The words here are what
 * every page shows.
 */

import {
  HUMAN_COMMIT_SEARCH_DEPTH,
  type Ci,
  type LastHumanCommit,
  type LastPush,
  type PortfolioRepository,
  type Stage,
} from './model'

/** A repository without a push for this long is asleep. */
const SLEEPING_AFTER_HOURS = 90 * 24

/** Stages in which somebody works on the repository, so a next step is due. */
const STAGES_IN_WORK: readonly Stage[] = ['Active', 'Polish', 'Waiting']

/**
 * Stages that set a repository aside: its state asks nothing of the owner.
 * Read by {@link needsAttention} and by {@link buildVigilLanes}.
 */
export const SET_ASIDE_STAGES: readonly Stage[] = [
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
 * - `Unknown`: nothing is known to be open, and the counts or CI are missing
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
 * What has not arrived or could not be read adds no sentence.
 * Called by {@link readHealth}, {@link needsAttention}, the sort by attention
 * and {@link RepositoryDetailsPanel}.
 *
 * @param repository - The repository.
 * @returns One phrase for each signal, `[]` when nothing is open.
 * @example
 * listSignals(repository) // => ['2 open pull requests', 'No next action']
 */
export function listSignals(repository: PortfolioRepository): string[] {
  const { openWork, defaultBranch, stage } = repository
  const signals: string[] = []
  if (repository.isArchivedOnGitHub) signals.push('Archived on GitHub')
  if (isSleeping(repository)) signals.push('No push in 90 days')
  if (defaultBranch.status === 'known' && defaultBranch.ci === 'failing') {
    signals.push(describeCi('failing'))
  }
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
  const { openWork, defaultBranch } = repository
  // CI that failed must not hide behind a word that says all is well
  const isEverythingKnown =
    openWork.status === 'known' &&
    defaultBranch.status === 'known' &&
    defaultBranch.ci !== 'unavailable'
  return isEverythingKnown ? 'Clear' : 'Unknown'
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
  return lastPush === null
    ? 'Never pushed'
    : `Pushed ${describeAge(lastPush.hoursAgo)}`
}

/**
 * Says when a person last committed to the default branch.
 *
 * Called by {@link LastHumanCommitText}.
 *
 * @param lastHumanCommit - What was found among the last commits.
 * @returns The age, or that no person is among them.
 * @example
 * describeLastHumanCommit({ status: 'found', at: '2026-05-01T12:00:00Z', hoursAgo: 5760 }) // => 'Human commit 8mo ago'
 * describeLastHumanCommit({ status: 'not-found' }) // => 'No human commit in the last 10'
 */
export function describeLastHumanCommit(
  lastHumanCommit: LastHumanCommit,
): string {
  switch (lastHumanCommit.status) {
    case 'found':
      return `Human commit ${describeAge(lastHumanCommit.hoursAgo)}`
    case 'not-found':
      return `No human commit in the last ${HUMAN_COMMIT_SEARCH_DEPTH}`
    case 'no-commits':
      return 'No commits'
    case 'unavailable':
      return 'Human commit unavailable'
  }
}

/** From here on a last push is newer than the last human commit by more than chance. */
const PUSH_WITHOUT_HUMAN_MS = 24 * 60 * 60 * 1000

/**
 * Whether the last push makes a repository look fresher than the people who
 * work on it do: their last commit on the default branch is a day or more
 * older, or none of the last ones is theirs. A bot pushed since, or somebody
 * pushed to another branch. Two ages that read the same (`4mo ago`) do not
 * count.
 *
 * Called by {@link OlderHumanCommit}: a list shows the human commit only
 * then, because everywhere else it would say the same as the last push.
 *
 * @param repository - The repository.
 * @returns `false` too while GitHub has not said.
 * @example
 * // pushed 2 hours ago, human commit 8 months ago
 * isPushWithoutHuman(repository) // => true
 */
export function isPushWithoutHuman({
  lastPush,
  defaultBranch,
}: Pick<PortfolioRepository, 'lastPush' | 'defaultBranch'>): boolean {
  if (defaultBranch.status !== 'known' || lastPush === null) return false
  const { lastHumanCommit } = defaultBranch
  if (lastHumanCommit.status !== 'found') {
    return lastHumanCommit.status === 'not-found'
  }
  // The moments and not the ages: while the page is sent again, the two ages
  // can be counted from different ones
  const gap = Date.parse(lastPush.at) - Date.parse(lastHumanCommit.at)
  return (
    gap >= PUSH_WITHOUT_HUMAN_MS &&
    describeAge(lastHumanCommit.hoursAgo) !== describeAge(lastPush.hoursAgo)
  )
}

/**
 * Says what CI reports about the default branch.
 *
 * Called by {@link listSignals}, {@link CiText} and {@link CiFailingBadge}.
 *
 * @param ci - The state.
 * @returns Two words.
 * @example
 * describeCi('failing') // => 'CI failing'
 * describeCi('none')    // => 'No CI'
 */
export function describeCi(ci: Ci): string {
  return ci === 'none' ? 'No CI' : `CI ${ci}`
}

/**
 * Says an age that is known in full days only, in the units of the other ages.
 *
 * Called by {@link matchVigilLanes} and {@link VigilRow}.
 *
 * @param daysAgo - Full days, 0 for less than one.
 * @returns The age in the largest unit that fits.
 * @example
 * describeDaysAgo(0)  // => '<1d ago'
 * describeDaysAgo(4)  // => '4d ago'
 * describeDaysAgo(61) // => '2mo ago'
 */
export function describeDaysAgo(daysAgo: number): string {
  // Not `<1h ago`: nobody counted the hours
  return daysAgo < 1 ? '<1d ago' : describeAge(daysAgo * 24)
}

/** `<1h ago`, `5h ago`, `2d ago`, `8mo ago`, `1y ago`. */
function describeAge(hoursAgo: number): string {
  const days = Math.floor(hoursAgo / 24)
  if (hoursAgo < 1) return '<1h ago'
  if (days < 1) return `${hoursAgo}h ago`
  if (days < 60) return `${days}d ago`
  if (days < 365) return `${Math.floor(days / 30)}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

/** `1 open issue`, `2 open issues`. */
function count(amount: number, singular: string): string {
  return `${amount.toLocaleString('en-US')} ${singular}${amount === 1 ? '' : 's'}`
}
