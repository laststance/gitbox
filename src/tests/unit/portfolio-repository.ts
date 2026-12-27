import type { DefaultBranchById } from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'

/**
 * A repository for the portfolio tests: public, pushed to yesterday by a
 * person, CI passing, nothing open, without a stage and on no board.
 *
 * @param overrides - The fields the test is about. `name` also sets `fullName`.
 * @returns A repository as {@link loadPortfolio} returns it, with what arrives
 *   after the list.
 * @example
 * buildRepository({ name: 'gitbox', stage: 'Active' }).fullName // => 'laststance/gitbox'
 */
export function buildRepository(
  overrides: Partial<PortfolioRepository> = {},
): PortfolioRepository {
  const name = overrides.name ?? 'nsx'
  const owner = overrides.owner ?? 'laststance'
  return {
    id: 1,
    owner,
    name,
    fullName: `${owner}/${name}`,
    description: 'Monorepo workspace CLI tool',
    language: 'TypeScript',
    topics: [],
    visibility: 'public',
    isFork: false,
    isArchivedOnGitHub: false,
    lastPush: { at: '2026-12-26T12:00:00Z', hoursAgo: 24 },
    websiteUrl: null,
    openWork: { status: 'known', issues: 0, pullRequests: 0 },
    defaultBranch: {
      status: 'known',
      ci: 'passing',
      lastHumanCommit: {
        status: 'found',
        at: '2026-12-26T12:00:00Z',
        hoursAgo: 24,
      },
    },
    stage: 'Inbox',
    priority: 'Normal',
    nextAction: '',
    card: null,
    note: '',
    links: [],
    v1Plan: null,
    ...overrides,
  }
}

/**
 * CI and the last human commit the repositories of a test hold, as the server
 * streams them behind the page. One whose `defaultBranch` is not known is
 * missing, as one GitHub gave no answer for.
 *
 * @param repositories - The repositories the page is rendered with.
 * @returns What `defaultBranchById` resolves to.
 * @example
 * Promise.resolve(toDefaultBranches([buildRepository()]))
 */
export function toDefaultBranches(
  repositories: readonly PortfolioRepository[],
): DefaultBranchById {
  return Object.fromEntries(
    repositories.flatMap(({ id, defaultBranch }) =>
      defaultBranch.status === 'known' ? [[id, { defaultBranch }]] : [],
    ),
  )
}
