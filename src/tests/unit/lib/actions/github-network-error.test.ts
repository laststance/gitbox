import { beforeEach, describe, expect, test, vi } from 'vitest'

const actionHarness = vi.hoisted(() => ({
  captureException: vi.fn(),
  checkRateLimit: vi.fn(),
  deleteRejectedGitHubTokenCookie: vi.fn(),
  findGitHubTokenCookieName: vi.fn(),
  getCachedGitHubRepositoryCatalog: vi.fn(),
  getGitHubCatalogErrorStatus: vi.fn(),
  getGitHubToken: vi.fn(),
  cookieDelete: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: actionHarness.captureException,
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    delete: actionHarness.cookieDelete,
  })),
  headers: vi.fn().mockResolvedValue({
    get: vi.fn().mockReturnValue('127.0.0.1'),
  }),
}))

vi.mock('@/lib/github/github-api', async (importOriginal) => ({
  ...(await importOriginal<typeof GitHubApi>()),
  getGitHubToken: actionHarness.getGitHubToken,
}))

vi.mock('@/lib/constants/cookies', () => ({
  deleteRejectedGitHubTokenCookie:
    actionHarness.deleteRejectedGitHubTokenCookie,
  findGitHubTokenCookieName: actionHarness.findGitHubTokenCookieName,
}))

vi.mock('@/lib/github/repository-catalog', () => ({
  getCachedGitHubRepositoryCatalog:
    actionHarness.getCachedGitHubRepositoryCatalog,
  getGitHubCatalogErrorStatus: actionHarness.getGitHubCatalogErrorStatus,
}))

vi.mock('@/lib/logger', () => ({
  createModuleLogger: vi.fn(() => ({
    error: actionHarness.logError,
    warn: actionHarness.logWarn,
  })),
}))

vi.mock('@/lib/rate-limit/check', () => ({
  checkRateLimit: actionHarness.checkRateLimit,
}))

import { getAuthenticatedRepositoryCatalog } from '@/lib/actions/github'
import { GitHubRequestError } from '@/lib/github/github-api'
import type * as GitHubApi from '@/lib/github/github-api'

describe('GitHub repository catalog network errors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    actionHarness.getGitHubToken.mockResolvedValue('gho_timeout_secret')
    actionHarness.checkRateLimit.mockReturnValue({ allowed: true })
    actionHarness.getGitHubCatalogErrorStatus.mockReturnValue(null)
  })

  test('returns a safe network error without sending the OAuth token to logs or Sentry', async () => {
    // Arrange
    const rawToken = 'gho_timeout_secret'
    const timeoutError = new GitHubRequestError(null, null, {
      cause: new Error(`Timed out while using ${rawToken}`),
    })
    actionHarness.getCachedGitHubRepositoryCatalog.mockRejectedValue(
      timeoutError,
    )

    // Act
    const result = await getAuthenticatedRepositoryCatalog()

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'GitHub API error: network failure',
    })
    expect(actionHarness.logError).not.toHaveBeenCalled()
    expect(actionHarness.logWarn).toHaveBeenCalledWith(
      { status: null, context: 'fetch repository catalog' },
      'GitHub API request failed',
    )
    expect(actionHarness.captureException).not.toHaveBeenCalled()
    expect(actionHarness.deleteRejectedGitHubTokenCookie).not.toHaveBeenCalled()
    expect(actionHarness.findGitHubTokenCookieName).not.toHaveBeenCalled()
    expect(
      JSON.stringify({
        result,
        logWarnCalls: actionHarness.logWarn.mock.calls,
        logErrorCalls: actionHarness.logError.mock.calls,
        captureExceptionCalls: actionHarness.captureException.mock.calls,
      }),
    ).not.toContain(rawToken)
  })

  test('returns a safe catalog error while logging only its status and action context', async () => {
    // Arrange
    const catalogError = new Error('upstream payload must stay private')
    actionHarness.getGitHubCatalogErrorStatus.mockReturnValue(500)
    actionHarness.getCachedGitHubRepositoryCatalog.mockRejectedValue(
      catalogError,
    )

    // Act
    const result = await getAuthenticatedRepositoryCatalog()

    // Assert
    expect(result).toEqual({
      success: false,
      error: 'GitHub API error: 500',
    })
    expect(actionHarness.logWarn).toHaveBeenCalledWith(
      { status: 500, context: 'fetch repository catalog' },
      'GitHub catalog request failed',
    )
    expect(JSON.stringify(actionHarness.logWarn.mock.calls)).not.toContain(
      catalogError.message,
    )
    expect(actionHarness.logError).not.toHaveBeenCalled()
    expect(actionHarness.captureException).not.toHaveBeenCalled()
  })

  test('drops the silent-refresh count after the catalog loads', async () => {
    // Arrange
    actionHarness.getCachedGitHubRepositoryCatalog.mockResolvedValue({
      currentUser: {
        id: 1,
        login: 'octocat',
        avatar_url: 'https://example.com/octocat.png',
        name: 'The Octocat',
        type: 'User',
      },
      organizations: [],
      repositories: [],
    })

    // Act
    const result = await getAuthenticatedRepositoryCatalog()

    // Assert
    expect(result.success).toBe(true)
    expect(actionHarness.cookieDelete).toHaveBeenCalledWith('gh_refresh_count')
  })
})
