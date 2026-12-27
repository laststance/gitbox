import type { PortfolioRepository } from '@/lib/portfolio/model'

/**
 * A repository for the portfolio tests: public, pushed to yesterday, nothing
 * open, without a stage and on no board.
 *
 * @param overrides - The fields the test is about. `name` also sets `fullName`.
 * @returns A repository as {@link loadPortfolio} returns it, with its counts.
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
