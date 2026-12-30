/**
 * Unit Tests: loading the page `/vigil`
 *
 * The browser gets the repositories the page is about, and GitHub is asked for
 * those only, without the page waiting for the answer.
 *
 * @see src/lib/portfolio/load-vigil.ts
 */

import { beforeEach, expect, test, vi } from 'vitest'

import type { PortfolioLoad } from '@/lib/portfolio/load-portfolio'
import { loadVigil } from '@/lib/portfolio/load-vigil'
import type { VigilFactsById } from '@/lib/portfolio/vigil'

import { buildRepository } from '../../portfolio-repository'

const { loadPortfolio, readVigilFacts, getGitHubToken } = vi.hoisted(() => ({
  loadPortfolio: vi.fn<() => Promise<PortfolioLoad>>(),
  readVigilFacts: vi.fn<(...sent: unknown[]) => Promise<VigilFactsById>>(),
  getGitHubToken: vi.fn<() => Promise<string | null>>(),
}))
vi.mock('@/lib/portfolio/load-portfolio', () => ({ loadPortfolio }))
vi.mock('@/lib/github/vigil-facts', () => ({ readVigilFacts }))
vi.mock('@/lib/github/github-api', () => ({ getGitHubToken }))

const LOADED_AT = Date.parse('2026-12-30T12:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  getGitHubToken.mockResolvedValue('fake-token')
  loadPortfolio.mockResolvedValue({
    status: 'ready',
    portfolio: {
      repositories: [
        buildRepository({ id: 1, name: 'mine' }),
        buildRepository({ id: 2, name: 'fork', isFork: true }),
        buildRepository({ id: 3, name: 'old', isArchivedOnGitHub: true }),
        buildRepository({ id: 4, name: 'set-aside', stage: 'Paused' }),
      ],
      openWorkById: Promise.resolve({}),
      defaultBranchById: Promise.resolve({}),
      loadedAt: LOADED_AT,
    },
    cardsWithoutRepository: [],
    nodeIdById: { 1: 'R_1', 2: 'R_2', 3: 'R_3' },
  })
})

// Value: protects=forks and archived repositories reach neither the browser nor GitHub's queries, one that was set aside does: a new stage can bring it back; fails_when=the filter is lost, or the page waits seconds for the facts; why_new=new load; seam=loadPortfolio and GitHub; no_claim=what the facts say
test('asks about the repositories of the page only, and does not wait for the answer', async () => {
  // Arrange: GitHub never answers
  readVigilFacts.mockReturnValue(new Promise(() => undefined))

  // Act
  const load = await loadVigil()

  // Assert
  if (load.status !== 'ready') throw new Error(load.status)
  expect(load.portfolio.repositories.map(({ name }) => name)).toEqual([
    'mine',
    'set-aside',
  ])
  expect(readVigilFacts).toHaveBeenCalledExactlyOnceWith(
    'fake-token',
    [
      { id: 1, nodeId: 'R_1' },
      { id: 4, nodeId: undefined },
    ],
    LOADED_AT,
  )
  expect(JSON.stringify(load)).not.toContain('fake-token')
  expect(JSON.stringify(load)).not.toContain('R_1')
})

// Value: protects=a sign-in that ended leads to the sign-in; fails_when=the page shows an empty list or asks GitHub without a token; why_new=new load; seam=as above; no_claim=none beyond protects
test.each<PortfolioLoad>([
  { status: 'sign-in-needed' },
  { status: 'too-many-requests', message: 'Wait a minute' },
])('hands on $status without asking GitHub', async (answer) => {
  loadPortfolio.mockResolvedValue(answer)
  expect(await loadVigil()).toEqual(answer)
  expect(readVigilFacts).not.toHaveBeenCalled()
})
