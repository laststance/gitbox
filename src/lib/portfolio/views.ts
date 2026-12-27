/**
 * The views and the filters of Repository Inbox.
 */

import { findDeploymentUrl } from './find-deployment-url'
import { isSleeping, needsAttention } from './health'
import { stages, type PortfolioRepository, type Stage } from './model'

/** A push within this many hours makes a repository active this month. */
const ACTIVE_WITHIN_HOURS = 30 * 24

/** The views in the order of the page. `id` stands in the address. */
export const INBOX_VIEWS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'needs-attention', label: 'Needs attention' },
  { id: 'all', label: 'All repositories' },
  { id: 'active-this-month', label: 'Active this month' },
  { id: 'sleeping', label: 'Sleeping 90d+' },
  { id: 'no-deployment', label: 'No deployment' },
  { id: 'maintenance', label: 'Maintenance' },
] as const
export type InboxViewId = (typeof INBOX_VIEWS)[number]['id']

/** The filters that ask GitHub's data. `id` stands in the address. */
export const GITHUB_FILTERS = [
  { id: 'open-prs', label: 'Open PRs' },
  { id: 'open-issues', label: 'Open issues' },
  { id: 'forks', label: 'Forks' },
  { id: 'archived-on-github', label: 'Archived on GitHub' },
  { id: 'no-description', label: 'No description' },
  { id: 'private', label: 'Private' },
  { id: 'public', label: 'Public' },
] as const

/** One filter for each stage. */
export const STAGE_FILTERS = stages.map((stage) => ({
  id: `stage-${stage.toLowerCase()}` as `stage-${Lowercase<Stage>}`,
  label: stage,
}))

/** `none` filters nothing. */
export type InboxFilterId =
  | 'none'
  | (typeof GITHUB_FILTERS)[number]['id']
  | (typeof STAGE_FILTERS)[number]['id']

/** What cannot be answered before the counts of issues and PRs have arrived. */
const NEEDS_OPEN_WORK: ReadonlySet<string> = new Set<
  InboxViewId | InboxFilterId
>(['needs-attention', 'open-prs', 'open-issues'])

/** What cannot be answered before CI has arrived. */
const NEEDS_DEFAULT_BRANCH: ReadonlySet<string> = new Set<InboxViewId>([
  'needs-attention',
])

/** What of GitHub's data is still on its way to the page. */
export interface PortfolioLoading {
  openWork: boolean
  defaultBranch: boolean
}

/**
 * Whether a view, a filter or a sort order has to wait for data that is on
 * its way. {@link RepositoryInbox}, {@link FocusBoard} and
 * {@link ProjectCockpit} show "Loading counts…" in its place.
 *
 * Called by {@link usePortfolio}.
 *
 * @param id - Id of a view, a filter or a sort order.
 * @param loading - What has not arrived.
 * @returns `true` for Needs attention without the counts or CI, and for Open
 *   PRs and Open issues without the counts.
 * @example
 * hasToWait('open-prs', { openWork: false, defaultBranch: true })        // => false
 * hasToWait('needs-attention', { openWork: false, defaultBranch: true }) // => true
 */
export function hasToWait(id: string, loading: PortfolioLoading): boolean {
  return (
    (loading.openWork && NEEDS_OPEN_WORK.has(id)) ||
    (loading.defaultBranch && NEEDS_DEFAULT_BRANCH.has(id))
  )
}

/**
 * Whether a repository belongs into a view. Called by {@link RepositoryInbox}
 * for the rows and for the number of each view.
 *
 * @param repository - The repository.
 * @param viewId - One of {@link INBOX_VIEWS}.
 * @returns Whether the view lists it.
 * @example
 * isInView({ ...repository, stage: 'Active' }, 'inbox') // => false
 */
export function isInView(
  repository: PortfolioRepository,
  viewId: InboxViewId,
): boolean {
  switch (viewId) {
    case 'inbox':
      return repository.stage === 'Inbox'
    case 'needs-attention':
      return needsAttention(repository)
    case 'all':
      return true
    case 'active-this-month':
      return (
        repository.lastPush !== null &&
        repository.lastPush.hoursAgo < ACTIVE_WITHIN_HOURS
      )
    case 'sleeping':
      return isSleeping(repository)
    case 'no-deployment':
      return findDeploymentUrl(repository) === null
    case 'maintenance':
      return repository.stage === 'Maintenance'
  }
}

/**
 * Whether a repository passes a filter. A repository whose counts are missing
 * passes neither Open PRs nor Open issues: nothing says it has any.
 *
 * Called by {@link RepositoryInbox}.
 *
 * @param repository - The repository.
 * @param filterId - The filter, `none` to let everything through.
 * @returns Whether the row stays.
 * @example
 * passesFilter({ ...repository, stage: 'Active' }, 'stage-active') // => true
 */
export function passesFilter(
  repository: PortfolioRepository,
  filterId: InboxFilterId,
): boolean {
  const { openWork } = repository
  switch (filterId) {
    case 'none':
      return true
    case 'open-prs':
      return openWork.status === 'known' && openWork.pullRequests > 0
    case 'open-issues':
      return openWork.status === 'known' && openWork.issues > 0
    case 'forks':
      return repository.isFork
    case 'archived-on-github':
      return repository.isArchivedOnGitHub
    case 'no-description':
      return !repository.description
    case 'private':
      // GitHub Enterprise also has `internal`, which is not public either
      return repository.visibility !== 'public'
    case 'public':
      return repository.visibility === 'public'
    default:
      return filterId === `stage-${repository.stage.toLowerCase()}`
  }
}
