import type {
  CheckFacts,
  CommitFacts,
  OutsideWorkFacts,
  VigilFacts,
  WeekState,
} from '@/lib/portfolio/vigil'

/** 13 weeks in which somebody worked in the last one only. */
export const WEEKS_ACTIVE_NOW: WeekState[] = [
  ...Array.from({ length: 12 }, (): WeekState => 'none'),
  'active',
]

/**
 * What GitHub says about a repository that needs nothing: CI passes, nobody
 * waits, and somebody worked on it yesterday.
 *
 * @param overrides - The facts the test is about, part by part.
 * @returns Facts with every part known.
 * @example
 * buildVigilFacts({ checks: { ci: 'none' } }) // CI blind
 */
export function buildVigilFacts({
  checks,
  openWork,
  commits,
}: {
  checks?: Partial<CheckFacts>
  openWork?: Partial<OutsideWorkFacts>
  commits?: Partial<CommitFacts>
} = {}): VigilFacts {
  return {
    checks: {
      status: 'known',
      ci: 'passing',
      checkCount: 4,
      failingChecks: [],
      failingWorkflows: [],
      failingAutomation: [],
      pendingCheck: null,
      ...checks,
    },
    openWork: {
      status: 'known',
      unansweredIssueCount: 0,
      oldestUnanswered: null,
      outsidePullRequestCount: 0,
      ...openWork,
    },
    commits: {
      status: 'known',
      pushedDaysAgo: 1,
      lastRealCommit: { at: '2026-12-26T12:00:00Z', daysAgo: 1 },
      weeks: WEEKS_ACTIVE_NOW,
      hasUnreadCommits: false,
      ...commits,
    },
  }
}
