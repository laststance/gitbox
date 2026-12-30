/**
 * What a user can decide about a GitHub repository.
 *
 * The table `repository_portfolio` refuses any other value whoever writes it.
 * `repository-portfolio-constraints.test.ts` fails when this file and the
 * migrations differ, so a new stage needs a migration too.
 */

import type { ProjectLink } from '@/lib/actions/project-info'
import type { V1Plan } from '@/lib/models/domain'
import type { Visibility } from '@/lib/types/domain-primitives'

/** Where a repository stands. One without a row in the table is in `Inbox`. */
export const stages = [
  'Inbox',
  'Active',
  'Polish',
  'Waiting',
  'Someday',
  'Paused',
  'Maintenance',
  'Done',
  'Archived',
] as const
export type Stage = (typeof stages)[number]

/** Highest first, the order a sort by priority uses. */
export const priorities = ['High', 'Normal', 'Low'] as const
export type Priority = (typeof priorities)[number]

/** Characters a next action may have. */
export const NEXT_ACTION_MAX_LENGTH = 280

/** Repositories one save may change. "Select all" takes this many at most. */
export const MAX_REPOSITORIES_PER_SAVE = 5000

/** What the owner decided about one repository: a row of `repository_portfolio`. */
export interface PortfolioEntry {
  stage: Stage
  priority: Priority
  /** One sentence, `''` without one. */
  nextAction: string
}

/**
 * The fields one save writes. Only these are sent and stored, so a new stage
 * cannot undo a next action that was written in another tab.
 *
 * @example
 * const change: PortfolioChange = { stage: 'Active' }
 */
export type PortfolioChange = Partial<PortfolioEntry>

/**
 * When somebody last pushed. The hours are counted by the server, so the page
 * reads the same before and after hydration.
 */
export interface LastPush {
  /** ISO 8601, as GitHub returns it. */
  at: string
  hoursAgo: number
}

/**
 * Open issues and pull requests of a repository. They arrive after the list,
 * and GitHub may not answer for each: a number stands only in `known`, so a
 * missing count cannot be shown as 0.
 */
export type OpenWork =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'known'; issues: number; pullRequests: number }

/**
 * What the checks say about the last commit of the default branch, taken
 * together as GitHub does: Actions, and any service that reports a status.
 * `none` when nothing checks it, `unavailable` when GitHub did not say.
 */
export type Ci = 'failing' | 'pending' | 'passing' | 'none' | 'unavailable'

/**
 * How many commits of the default branch are looked at for one by a person.
 * More take GitHub longer: of 243 repositories 10 found one in 237, 20 in 238
 * (2026-12-28).
 */
export const HUMAN_COMMIT_SEARCH_DEPTH = 10

/** The last commit of the default branch that a person wrote, and no bot. */
export type LastHumanCommit =
  /** `at` as GitHub returns it (ISO 8601), the hours as in {@link LastPush}. */
  | { status: 'found'; at: string; hoursAgo: number }
  /** None of the last {@link HUMAN_COMMIT_SEARCH_DEPTH} commits is by a person. */
  | { status: 'not-found' }
  /** Nobody has committed anything yet. */
  | { status: 'no-commits' }
  /** GitHub did not say who wrote a commit that is newer than any human one. */
  | { status: 'unavailable' }

/**
 * CI and the last human commit of a repository. Like {@link OpenWork} they
 * arrive after the list, in an answer of their own.
 */
export type DefaultBranch =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'known'; ci: Ci; lastHumanCommit: LastHumanCommit }

/** The card of a repository on a board. */
export interface PortfolioCard {
  id: string
  boardId: string
  boardName: string
  /**
   * Owner and name as the card spells them. A repository renamed on GitHub has
   * others, until the card is refreshed. Links to a card and the draft of a
   * note go by these.
   */
  owner: string
  name: string
}

/** One repository as the pages show it. */
export interface PortfolioRepository extends PortfolioEntry {
  /** GitHub's numeric id. It stays through a rename and is the key of the row. */
  id: number
  owner: string
  name: string
  /** `owner/name`, as GitHub spells it. */
  fullName: string
  description: string | null
  language: string | null
  topics: string[]
  visibility: Visibility
  isFork: boolean
  /** Read-only on GitHub. Not the stage `Archived`, which changes nothing there. */
  isArchivedOnGitHub: boolean
  /** `null` when nobody has pushed yet. */
  lastPush: LastPush | null
  /** The website given on GitHub, when it can be opened. */
  websiteUrl: string | null
  openWork: OpenWork
  defaultBranch: DefaultBranch
  /**
   * Its cards, one for each board it is on, in the order of `/boards`; one whose
   * GitHub id is not known yet comes last. Empty when it is on none. All show the
   * same note, links and v1 plan, so what the page saves of these goes through
   * the first.
   */
  cards: PortfolioCard[]
  /** Text of the note. `''` without one, and without a card. */
  note: string
  /** Links with an address that can be opened. Empty without a card. */
  links: ProjectLink[]
  /** `null` without one, and without a card. */
  v1Plan: V1Plan | null
}

/**
 * Finds the repository a card belongs to. Called by {@link ProjectCockpit} and
 * {@link useRepositoryNote}, which know the card whose note is open.
 *
 * @param repositories - Those of the page.
 * @param cardId - Id of the card, on any of the boards of the repository.
 * @returns The repository, `undefined` when none has that card.
 * @example
 * findRepositoryOfCard(repositories, 'card-1') // => { fullName: 'laststance/nsx', … }
 */
export function findRepositoryOfCard(
  repositories: readonly PortfolioRepository[],
  cardId: string,
): PortfolioRepository | undefined {
  return repositories.find(({ cards }) => cards.some(({ id }) => id === cardId))
}
