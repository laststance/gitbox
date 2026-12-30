/**
 * Tells the commits somebody worked on from those that only move the last
 * push: bots, dependency updates, and one edit made in many repositories.
 *
 * For the server: {@link isBot} lives beside code that reads cookies.
 */

import type { z } from 'zod'

import { isBot, type commitAuthorSchema } from '@/lib/github/default-branches'

import { VIGIL_WEEKS, type CommitFacts, type WeekState } from './vigil'

const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * MINUTE_MS

/** One edit in so many repositories within this time is a sweep. */
const SWEEP_REPOSITORIES = 3
const SWEEP_WINDOW_MS = 10 * MINUTE_MS

/** Days between a real commit and the push from which on the band shows bots. */
const BOT_WEEKS_FROM_DAYS = 7

/** Headlines of dependency updates and releases, also when a person merges them. */
const CHORE_HEADLINE =
  /^(chore|build)\(deps(-dev)?\)|^Merge pull request .*(dependabot|renovate)\/|^Bump |^chore: bump|^chore\(release\)/i

/** One commit of a default branch, as GitHub names it. */
export interface ReadCommit {
  committedDate: string
  messageHeadline: string
  author?: z.infer<typeof commitAuthorSchema>
}

/** What GitHub said about the default branch of one repository. */
export interface ReadHistory {
  pushedAt: string | null
  /** `null` for a repository without a commit. */
  commits: readonly ReadCommit[] | null
  /** Commits in the window, also those that were not read. */
  commitCount: number
}

/**
 * Full days since a moment GitHub named. Called by {@link readCommitFacts} and
 * {@link readVigilFacts}.
 *
 * @param moment - ISO 8601.
 * @param now - When the page began to load, in milliseconds.
 * @returns Rounded down, and 0 for a moment ahead of this clock.
 * @example
 * countDaysAgo('2026-12-28T13:00:00Z', Date.parse('2026-12-30T12:00:00Z')) // => 1
 */
export function countDaysAgo(moment: string, now: number): number {
  return Math.floor(Math.max(0, now - Date.parse(moment)) / DAY_MS)
}

/**
 * Finds the last real commit of repositories and what each of the last 13
 * weeks was.
 *
 * Takes all repositories at once: a sweep shows only across them. Called by
 * {@link readVigilFacts}.
 *
 * @param historyById - What was read, by GitHub's repository id.
 * @param now - When the page began to load, in milliseconds.
 * @returns The facts by the same id.
 * @example
 * readCommitFacts(new Map([[7, history]]), now).get(7)?.lastRealCommit
 * // => { at: '2026-12-26T09:00:00Z', daysAgo: 4 }
 */
export function readCommitFacts(
  historyById: ReadonlyMap<number, ReadHistory>,
  now: number,
): Map<number, CommitFacts> {
  const sweptCommits = findSweptCommits(historyById)
  return new Map(
    [...historyById].map(([id, history]) => [
      id,
      toCommitFacts(history, sweptCommits, now),
    ]),
  )
}

/** The commits that are one edit made in three or more repositories at once. */
function findSweptCommits(
  historyById: ReadonlyMap<number, ReadHistory>,
): ReadonlySet<ReadCommit> {
  const commitsByHeadline = Map.groupBy(
    [...historyById].flatMap(([repositoryId, { commits }]) =>
      (commits ?? []).map((commit) => ({
        commit,
        repositoryId,
        atMs: Date.parse(commit.committedDate),
      })),
    ),
    ({ commit }) => commit.messageHeadline.trim(),
  )

  const swept = new Set<ReadCommit>()
  for (const sameHeadline of commitsByHeadline.values()) {
    const byTime = sameHeadline.sort(
      (first, second) => first.atMs - second.atMs,
    )
    let endIndex = 0
    // Every commit begins a window of its own, so a sweep is found wherever
    // it lies between commits of the same words on other days
    for (const [index, { atMs }] of byTime.entries()) {
      while ((byTime[endIndex]?.atMs ?? Infinity) <= atMs + SWEEP_WINDOW_MS) {
        endIndex += 1
      }
      const inWindow = byTime.slice(index, endIndex)
      const repositoryIds = new Set(
        inWindow.map(({ repositoryId }) => repositoryId),
      )
      if (repositoryIds.size < SWEEP_REPOSITORIES) continue
      for (const { commit } of inWindow) swept.add(commit)
    }
  }
  return swept
}

function toCommitFacts(
  { pushedAt, commits, commitCount }: ReadHistory,
  sweptCommits: ReadonlySet<ReadCommit>,
  now: number,
): CommitFacts {
  // GitHub names the day an empty repository was made as its last push
  const pushedDaysAgo = commits && pushedAt ? countDaysAgo(pushedAt, now) : null
  const read = (commits ?? [])
    .map((commit) => ({
      commit,
      daysAgo: countDaysAgo(commit.committedDate, now),
    }))
    .filter(({ daysAgo }) => toWeekIndex(daysAgo) >= 0)
    // GitHub follows the parents of a commit, which can be newer than it
    .sort(
      (first, second) =>
        Date.parse(second.commit.committedDate) -
        Date.parse(first.commit.committedDate),
    )
  const real = read.filter(
    ({ commit }) =>
      // One whose author GitHub does not name may be a person's
      !(commit.author && isBot(commit.author)) &&
      !CHORE_HEADLINE.test(commit.messageHeadline) &&
      !sweptCommits.has(commit),
  )
  const hasUnreadCommits = commitCount > (commits?.length ?? 0)
  const [lastReal] = real
  const oldestRead = read.at(-1)

  return {
    pushedDaysAgo,
    lastRealCommit: lastReal
      ? { at: lastReal.commit.committedDate, daysAgo: lastReal.daysAgo }
      : null,
    weeks: toWeeks({
      realWeeks: new Set(real.map(({ daysAgo }) => toWeekIndex(daysAgo))),
      lastRealDaysAgo: lastReal?.daysAgo ?? null,
      pushedDaysAgo,
      firstReadWeek:
        hasUnreadCommits && oldestRead ? toWeekIndex(oldestRead.daysAgo) : 0,
    }),
    hasUnreadCommits,
  }
}

/** Where a day stands in the band. Below 0 it lies before the first week. */
function toWeekIndex(daysAgo: number): number {
  return VIGIL_WEEKS - 1 - Math.floor(daysAgo / 7)
}

function toWeeks({
  realWeeks,
  lastRealDaysAgo,
  pushedDaysAgo,
  firstReadWeek,
}: {
  /** Weeks with a real commit. */
  realWeeks: ReadonlySet<number>
  lastRealDaysAgo: number | null
  pushedDaysAgo: number | null
  /** The week of the oldest commit that was read. */
  firstReadWeek: number
}): WeekState[] {
  const lastActiveWeek = Math.max(-1, ...realWeeks)
  const lastPushedWeek =
    pushedDaysAgo !== null &&
    (lastRealDaysAgo === null ||
      lastRealDaysAgo - pushedDaysAgo >= BOT_WEEKS_FROM_DAYS)
      ? toWeekIndex(pushedDaysAgo)
      : -1
  return Array.from({ length: VIGIL_WEEKS }, (_, week) => {
    if (realWeeks.has(week)) return 'active'
    if (week < firstReadWeek) return 'unread'
    return week > lastActiveWeek && week <= lastPushedWeek ? 'bot' : 'none'
  })
}
