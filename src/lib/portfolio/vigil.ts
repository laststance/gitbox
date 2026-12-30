/**
 * Which repositories need a look, and why: the rules of the page `/vigil`.
 *
 * Pure, and read by the browser: a new stage moves a repository without the
 * server. What GitHub says comes from {@link readVigilFacts}.
 */

import { describeCi, describeDaysAgo, SET_ASIDE_STAGES } from './health'
import type { Ci, PortfolioRepository } from './model'

/** Weeks the page looks back, this one included. */
export const VIGIL_WEEKS = 13

/** A check that has been pending for this long will not come back. */
export const PENDING_TOO_LONG_DAYS = 2

/** A push within this time makes a repository look maintained. */
const FRESH_PUSH_DAYS = 21

/** CI is missed where somebody pushed within this time. */
const CI_EXPECTED_DAYS = 90

/** A red build matters more where somebody pushed within this time. */
const BUSY_PUSH_DAYS = 3

/** Names of failing checks a row says. The others are counted. */
const NAMED_CHECKS = 2

/**
 * The lanes in the order of the page. A repository stands in the first that it
 * matches. `emptyText` is what a lane says that no repository matches.
 */
const VIGIL_LANES = [
  {
    id: 'build-red',
    title: 'Build red',
    emptyText: 'Every build is green',
  },
  {
    id: 'waiting',
    title: 'Someone is waiting',
    emptyText: 'Nobody is waiting on a reply',
  },
  {
    id: 'automation-broken',
    title: 'Automation broken',
    emptyText: 'No automation is failing',
  },
  {
    id: 'ci-blind',
    title: 'CI blind',
    emptyText: 'Every repository pushed to in 90 days has CI',
  },
  {
    id: 'looks-maintained',
    title: "Looks maintained — isn't",
    emptyText: 'Every fresh-looking repository is fresh',
  },
] as const
export type VigilLaneId = (typeof VIGIL_LANES)[number]['id']

/**
 * What a week of the band shows.
 *
 * - `active`: a real commit
 * - `bot`: a push came later than the last real commit, so GitHub shows the
 *   repository as alive
 * - `none`: no real commit
 * - `unread`: older than the commits GitHub was asked for
 */
export type WeekState = 'active' | 'bot' | 'none' | 'unread'

/** GitHub answers each part on its own, and may leave one out. */
type Answer<Facts> = { status: 'unavailable' } | ({ status: 'known' } & Facts)

/** What checks the last commit of the default branch, and how it went. */
export interface CheckFacts {
  ci: Ci
  checkCount: number
  /** One name for each check that failed. Two checks can have one name. */
  failingChecks: string[]
  /** Workflows whose newest completed run failed, whatever started it. */
  failingWorkflows: { name: string; event: string }[]
  /** The same for the workflows GitHub starts itself: Dependabot, for one. */
  failingAutomation: { name: string; daysAgo: number }[]
  /** The one that has been pending longest, from {@link PENDING_TOO_LONG_DAYS} on. */
  pendingCheck: { name: string; daysAgo: number } | null
}

/** What people from outside wait for. */
export interface OutsideWorkFacts {
  /** Open issues of outsiders without a comment of a maintainer. */
  unansweredIssueCount: number
  oldestUnanswered: { author: string; daysAgo: number } | null
  outsidePullRequestCount: number
}

/** Who worked on the default branch in the last {@link VIGIL_WEEKS} weeks. */
export interface CommitFacts {
  /** `null` for a repository without a commit. */
  pushedDaysAgo: number | null
  lastRealCommit: { at: string; daysAgo: number } | null
  /** One entry a week, the oldest first. */
  weeks: WeekState[]
  /** More commits than GitHub was asked for: an older one can be a real one. */
  hasUnreadCommits: boolean
}

/** What GitHub says about one repository, in three answers. */
export interface VigilFacts {
  checks: Answer<CheckFacts>
  openWork: Answer<OutsideWorkFacts>
  commits: Answer<CommitFacts>
}

/** By GitHub's repository id. */
export type VigilFactsById = Record<number, VigilFacts>

/** What GitHub says about a repository it gave no answer for. */
const NO_FACTS: VigilFacts = {
  checks: { status: 'unavailable' },
  openWork: { status: 'unavailable' },
  commits: { status: 'unavailable' },
}

/** The answers a lane is read from. Without them it can be told of no repository. */
const PARTS_OF_LANE: Record<VigilLaneId, readonly (keyof VigilFacts)[]> = {
  'build-red': ['checks'],
  waiting: ['openWork'],
  'automation-broken': ['checks'],
  'ci-blind': ['checks', 'commits'],
  'looks-maintained': ['commits'],
}

/** Says why a repository belongs into a lane, `null` when it does not. */
const REASON_FOR_LANE: Record<
  VigilLaneId,
  (facts: VigilFacts) => string | null
> = {
  'build-red': describeRedBuild,
  waiting: describeWaiting,
  'automation-broken': describeBrokenAutomation,
  'ci-blind': describeMissingCi,
  'looks-maintained': describeMissingWork,
}

/** A lane a repository belongs into, and why. */
interface LaneMatch {
  id: VigilLaneId
  title: string
  reason: string
}

/** One row of a lane. */
export interface VigilEntry {
  repository: PortfolioRepository
  facts: VigilFacts
  reason: string
  /** The other lanes it matches, by their titles, in the order of the page. */
  also: string[]
}

/** The lanes of the page, and what stands in none. */
export interface VigilLanes {
  lanes: {
    id: VigilLaneId
    title: string
    /** What the lane says when no repository matches it. */
    emptyText: string
    /** Repositories that match it too and stand in a lane above. */
    listedAboveCount: number
    /** The one with the most points first. */
    entries: VigilEntry[]
    /** `false` when GitHub left out an answer this lane is read from. */
    isCertain: boolean
  }[]
  /** Nothing to triage, or set aside by its stage. By name. */
  quiet: PortfolioRepository[]
  /** GitHub left an answer out, and the others put them in no lane. */
  unansweredCount: number
}

/**
 * Whether the page is about a repository at all: a fork is somebody else's
 * work, and one that is archived on GitHub is read-only.
 *
 * Called by {@link loadVigil}.
 *
 * @param repository - The repository.
 * @returns `false` for a fork and for one archived on GitHub.
 * @example
 * isOnVigil({ isFork: true, isArchivedOnGitHub: false }) // => false
 */
export function isOnVigil({
  isFork,
  isArchivedOnGitHub,
}: Pick<PortfolioRepository, 'isFork' | 'isArchivedOnGitHub'>): boolean {
  return !isFork && !isArchivedOnGitHub
}

/**
 * Whether the stage of a repository says that its state asks for nothing.
 *
 * Called by {@link buildVigilLanes} and {@link VigilSection}.
 *
 * @param repository - The repository.
 * @returns `true` for Someday, Paused, Done and Archived.
 * @example
 * isSetAside({ stage: 'Paused' }) // => true
 */
export function isSetAside({
  stage,
}: Pick<PortfolioRepository, 'stage'>): boolean {
  return SET_ASIDE_STAGES.includes(stage)
}

/**
 * Names every lane a repository belongs into, whatever its stage.
 *
 * An answer GitHub left out makes no match. Called by {@link buildVigilLanes}
 * and {@link VigilSection}.
 *
 * @param facts - What GitHub says.
 * @returns The lanes in the order of the page, `[]` without one.
 * @example
 * matchVigilLanes(facts)
 * // => [{ id: 'build-red', title: 'Build red', reason: '1 of 4 checks failing: lint' }]
 */
export function matchVigilLanes(facts: VigilFacts): LaneMatch[] {
  return VIGIL_LANES.flatMap(({ id, title }) => {
    const reason = REASON_FOR_LANE[id](facts)
    return reason === null ? [] : [{ id, title, reason }]
  })
}

/**
 * Whether GitHub gave every answer about a repository. Called by
 * {@link buildVigilLanes} and {@link VigilSection}.
 *
 * @param facts - What GitHub says.
 * @returns `false` when a part is missing.
 * @example
 * isAnswered({ ...facts, commits: { status: 'unavailable' } }) // => false
 */
export function isAnswered(facts: VigilFacts): boolean {
  return Object.values(facts).every(({ status }) => status === 'known')
}

/**
 * Finds what GitHub says about a repository. Called by the page for a row
 * and for the details.
 *
 * @param factsById - The answers.
 * @param repositoryId - GitHub's id.
 * @returns The facts, all of them `unavailable` for a repository without any.
 * @example
 * findVigilFacts({}, 7).checks // => { status: 'unavailable' }
 */
export function findVigilFacts(
  factsById: VigilFactsById,
  repositoryId: number,
): VigilFacts {
  return factsById[repositoryId] ?? NO_FACTS
}

/**
 * Puts each repository in one place of the page: the first lane it matches,
 * else quiet. One that was set aside is quiet whatever GitHub says or leaves
 * out. One with a missing answer and no lane is counted apart: nobody knows
 * that it is quiet.
 *
 * Called by {@link VigilPage} when GitHub's answers arrive and after each
 * change of a stage.
 *
 * @param repositories - The repositories of the page.
 * @param factsById - What GitHub says.
 * @returns The lanes with their rows, and the rest.
 * @example
 * const { lanes, quiet, unansweredCount } = buildVigilLanes(repositories, factsById)
 * lanes[0] // => { id: 'build-red', title: 'Build red', entries: [...], isCertain: true, … }
 */
export function buildVigilLanes(
  repositories: readonly PortfolioRepository[],
  factsById: VigilFactsById,
): VigilLanes {
  const entriesByLane = new Map<VigilLaneId, VigilEntry[]>()
  const listedAboveCounts = new Map<VigilLaneId, number>()
  const missingParts = new Set<keyof VigilFacts>()
  const quiet: PortfolioRepository[] = []
  let unansweredCount = 0

  for (const repository of repositories) {
    if (isSetAside(repository)) {
      quiet.push(repository)
      continue
    }
    const facts = findVigilFacts(factsById, repository.id)
    if (facts.checks.status !== 'known') missingParts.add('checks')
    if (facts.openWork.status !== 'known') missingParts.add('openWork')
    if (facts.commits.status !== 'known') missingParts.add('commits')

    const [match, ...others] = matchVigilLanes(facts)
    if (match) {
      const entries = entriesByLane.get(match.id) ?? []
      entries.push({
        repository,
        facts,
        reason: match.reason,
        also: others.map(({ title }) => title),
      })
      entriesByLane.set(match.id, entries)
      for (const { id } of others) {
        listedAboveCounts.set(id, (listedAboveCounts.get(id) ?? 0) + 1)
      }
    } else if (isAnswered(facts)) {
      quiet.push(repository)
    } else {
      unansweredCount += 1
    }
  }

  return {
    lanes: VIGIL_LANES.map((lane) => ({
      ...lane,
      entries: sortByPoints(entriesByLane.get(lane.id) ?? []),
      listedAboveCount: listedAboveCounts.get(lane.id) ?? 0,
      isCertain: !PARTS_OF_LANE[lane.id].some((part) => missingParts.has(part)),
    })),
    quiet: quiet.sort(compareNames),
    unansweredCount,
  }
}

/** One piece of the band: weeks of one state behind each other. */
interface WeekSpan {
  state: WeekState
  weekCount: number
}

/**
 * Merges equal weeks that follow each other. Called by {@link WeekBand}.
 *
 * @param weeks - One state a week, the oldest first.
 * @returns The pieces in the same order.
 * @example
 * mergeWeeks(['none', 'none', 'active'])
 * // => [{ state: 'none', weekCount: 2 }, { state: 'active', weekCount: 1 }]
 */
export function mergeWeeks(weeks: readonly WeekState[]): WeekSpan[] {
  const spans: WeekSpan[] = []
  for (const state of weeks) {
    const last = spans.at(-1)
    if (last?.state === state) last.weekCount += 1
    else spans.push({ state, weekCount: 1 })
  }
  return spans
}

/** What a piece of the band says to somebody who cannot see it. */
const WEEK_TEXTS: Record<WeekState, string> = {
  active: 'active',
  bot: 'bots only',
  none: 'without work',
  unread: 'not read',
}

/**
 * Says the band in one sentence. Called by {@link WeekBand}.
 *
 * @param weeks - One state a week, the oldest first.
 * @returns The pieces in the order of the band.
 * @example
 * describeWeeks(weeks) // => '13 weeks, oldest first: 2 active, 5 without work, 6 bots only'
 */
export function describeWeeks(weeks: readonly WeekState[]): string {
  const pieces = mergeWeeks(weeks).map(
    ({ state, weekCount }) => `${weekCount} ${WEEK_TEXTS[state]}`,
  )
  return `${weeks.length} weeks, oldest first: ${pieces.join(', ')}`
}

/**
 * Whether the build of a repository is red: the checks of the last commit
 * failed, or the newest run of a workflow did. `statusCheckRollup` does not
 * see a workflow that ran on a schedule or by hand.
 *
 * Called by {@link CiMark}.
 *
 * @param facts - What GitHub says.
 * @returns `false` too when GitHub did not say.
 * @example
 * isBuildRed(facts) // => true
 */
export function isBuildRed(facts: VigilFacts): boolean {
  return describeRedBuild(facts) !== null
}

/** `1 of 4 checks failing: lint`, `E2E failing (schedule)`. */
function describeRedBuild({ checks }: VigilFacts): string | null {
  if (checks.status !== 'known') return null
  const { ci, checkCount, failingChecks, failingWorkflows } = checks
  if (ci === 'failing') {
    // Cancelled, or behind the checks that were read: which one, nobody knows
    if (failingChecks.length === 0) return describeCi('failing')
    return `${failingChecks.length} of ${checkCount} ${checkCount === 1 ? 'check' : 'checks'} failing: ${nameSome(failingChecks)}`
  }
  const [first, ...others] = failingWorkflows
  return first
    ? `${first.name} failing (${first.event})${describeOthers(others.length)}`
    : null
}

/** `@somebody waiting 857d, 2 more`, `1 outside pull request open`. */
function describeWaiting({ openWork }: VigilFacts): string | null {
  if (openWork.status !== 'known') return null
  const { oldestUnanswered, unansweredIssueCount, outsidePullRequestCount } =
    openWork
  if (oldestUnanswered) {
    return `@${oldestUnanswered.author} waiting ${describeDays(oldestUnanswered.daysAgo)}${describeOthers(unansweredIssueCount - 1)}`
  }
  return outsidePullRequestCount > 0
    ? `${outsidePullRequestCount} outside pull ${outsidePullRequestCount === 1 ? 'request' : 'requests'} open`
    : null
}

/** `Dependabot Updates failing 14d`. */
function describeBrokenAutomation({ checks }: VigilFacts): string | null {
  if (checks.status !== 'known') return null
  const [first, ...others] = checks.failingAutomation
  return first
    ? `${first.name} failing ${describeDays(first.daysAgo)}${describeOthers(others.length)}`
    : null
}

/** `No CI`, `Chromatic pending 284d`. */
function describeMissingCi({ checks, commits }: VigilFacts): string | null {
  if (checks.status !== 'known' || commits.status !== 'known') return null
  if (!isPushedWithin(commits, CI_EXPECTED_DAYS)) return null
  if (checks.ci === 'none') return describeCi('none')
  return checks.pendingCheck
    ? `${checks.pendingCheck.name} pending ${describeDays(checks.pendingCheck.daysAgo)}`
    : null
}

/** `Pushed 4d ago, last real commit 2mo ago`. */
function describeMissingWork({ commits }: VigilFacts): string | null {
  if (commits.status !== 'known') return null
  const { pushedDaysAgo, lastRealCommit, hasUnreadCommits } = commits
  if (pushedDaysAgo === null || !isPushedWithin(commits, FRESH_PUSH_DAYS)) {
    return null
  }
  const push = `Pushed ${describeDaysAgo(pushedDaysAgo)}`
  if (!lastRealCommit) {
    return hasUnreadCommits
      ? `${push}, none of the last 100 commits is real`
      : `${push}, no real commit in ${VIGIL_WEEKS} weeks`
  }
  return lastRealCommit.daysAgo >= FRESH_PUSH_DAYS
    ? `${push}, last real commit ${describeDaysAgo(lastRealCommit.daysAgo)}`
    : null
}

/** Whether the last push is less than so many full days old. */
function isPushedWithin(
  { pushedDaysAgo }: Pick<CommitFacts, 'pushedDaysAgo'>,
  days: number,
): boolean {
  return pushedDaysAgo !== null && pushedDaysAgo < days
}

/** `857d`, `<1d`. */
function describeDays(days: number): string {
  return days < 1 ? '<1d' : `${days}d`
}

/** `, 2 more`, and nothing for none. */
function describeOthers(otherCount: number): string {
  return otherCount > 0 ? `, ${otherCount} more` : ''
}

/** `lint, test +2`: each name once. */
function nameSome(names: readonly string[]): string {
  const distinct = [...new Set(names)]
  const unnamedCount = distinct.length - NAMED_CHECKS
  const named = distinct.slice(0, NAMED_CHECKS).join(', ')
  return unnamedCount > 0 ? `${named} +${unnamedCount}` : named
}

/** The most points first, then by name. */
function sortByPoints(entries: readonly VigilEntry[]): VigilEntry[] {
  return entries
    .map((entry) => ({ entry, points: countPoints(entry.facts) }))
    .sort(
      (first, second) =>
        second.points - first.points ||
        compareNames(first.entry.repository, second.entry.repository),
    )
    .map(({ entry }) => entry)
}

function compareNames(
  first: Pick<PortfolioRepository, 'fullName'>,
  second: Pick<PortfolioRepository, 'fullName'>,
): number {
  // A locale of its own: the server and every browser sort alike
  return first.fullName.localeCompare(second.fullName, 'en-US')
}

/**
 * How urgent a repository is, over all lanes it matches: a red build that
 * people work on comes before one nobody will see.
 */
function countPoints(facts: VigilFacts): number {
  const { checks, openWork, commits } = facts
  let points = 0
  if (isBuildRed(facts)) {
    points += 40
    if (commits.status === 'known' && isPushedWithin(commits, BUSY_PUSH_DAYS)) {
      points += 25
    }
  }
  if (openWork.status === 'known') {
    if (openWork.oldestUnanswered) {
      points += 35 + Math.min(20, openWork.oldestUnanswered.daysAgo / 40)
    }
    if (openWork.outsidePullRequestCount > 0) points += 20
  }
  if (commits.status === 'known' && describeMissingWork(facts) !== null) {
    const daysWithoutWork = commits.lastRealCommit?.daysAgo ?? VIGIL_WEEKS * 7
    const daysOfShow = daysWithoutWork - (commits.pushedDaysAgo ?? 0)
    points += 15 + Math.min(15, daysOfShow / 4)
  }
  if (checks.status === 'known') {
    if (checks.failingAutomation.length > 0) points += 12
    if (checks.pendingCheck) points += 10
  }
  return Math.round(points)
}
