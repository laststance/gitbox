/**
 * Unit Tests: useRepositoryCatalog Hook
 *
 * Verifies the repository picker catalog remains idle while closed, performs
 * one aggregate request on first open, retains successful data across reopens,
 * drops an earlier opening's answer when a later opening is already in flight,
 * and exposes retryable authentication and generic failures.
 */

import { act, renderHook, waitFor } from '@testing-library/react'
import { memo } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { useRepositoryCatalog } from '@/hooks/board/useRepositoryCatalog'
import {
  getAuthenticatedRepositoryCatalog,
  type GitHubRepositoryCatalog,
} from '@/lib/actions/github'
import { toStatusListId } from '@/lib/types/brands'
import {
  clearGitHubRefreshAttempts,
  handleGitHubTokenMissing,
} from '@/lib/utils/handle-github-token-missing'
import { settleSave } from '@/lib/utils/open-saves'

vi.mock('@/lib/actions/github', () => ({
  getAuthenticatedRepositoryCatalog: vi.fn(),
}))

vi.mock('@/lib/utils/handle-github-token-missing', () => ({
  clearGitHubRefreshAttempts: vi.fn(),
  handleGitHubTokenMissing: vi.fn(),
}))

const repositoryCatalog: GitHubRepositoryCatalog = {
  currentUser: {
    id: 1,
    login: 'octocat',
    avatar_url: 'https://example.com/octocat.png',
    name: 'The Octocat',
    type: 'User',
  },
  organizations: [
    {
      id: 10,
      login: 'laststance',
      avatar_url: 'https://example.com/laststance.png',
      description: 'Laststance organization',
    },
    {
      id: 11,
      login: 'OCTOCAT',
      avatar_url: 'https://example.com/octocat.png',
      description: 'Case-insensitive current-user entry',
    },
  ],
  repositories: [
    {
      id: 100,
      node_id: 'node-100',
      name: 'gitbox',
      full_name: 'laststance/gitbox',
      owner: {
        login: 'laststance',
        avatar_url: 'https://example.com/laststance.png',
      },
      description: 'Repository catalog test fixture',
      html_url: 'https://github.com/laststance/gitbox',
      homepage: null,
      stargazers_count: 42,
      watchers_count: 42,
      language: 'TypeScript',
      topics: ['kanban'],
      visibility: 'public',
      updated_at: '2026-07-16T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
    },
  ],
}

describe('useRepositoryCatalog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(handleGitHubTokenMissing).mockReturnValue(true)
    window.history.replaceState({}, '', '/board/board-1')
  })

  test('stays idle without requesting GitHub data while the picker is closed', () => {
    // Arrange
    const isPickerOpen = false

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(isPickerOpen))

    // Assert
    expect(result.current).toEqual({
      currentUser: null,
      organizations: [],
      filteredOrganizations: [],
      userRepos: [],
      isLoadingCatalog: false,
      catalogError: null,
    })
    expect(getAuthenticatedRepositoryCatalog).not.toHaveBeenCalled()
  })

  test('shows loading on the first render of a picker restored after authentication', () => {
    // Arrange
    const RestoredPicker = memo(function RestoredPicker() {
      const { isLoadingCatalog } = useRepositoryCatalog(true)
      return (
        <div role="status">
          {isLoadingCatalog ? 'Loading repositories…' : ''}
        </div>
      )
    })

    // Act
    const html = renderToString(<RestoredPicker />)

    // Assert
    expect(html).toBe('<div role="status">Loading repositories…</div>')
  })

  test('requests the aggregate catalog exactly once when the picker opens', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: true,
      data: repositoryCatalog,
    })

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(true))

    // Assert
    await waitFor(() => {
      expect(result.current.isLoadingCatalog).toBe(false)
    })
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
  })

  test('exposes the complete repository catalog and excludes the current user from organization filters', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: true,
      data: repositoryCatalog,
    })

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(true))

    // Assert
    await waitFor(() => {
      expect(result.current.currentUser).toEqual(repositoryCatalog.currentUser)
    })
    expect(result.current.organizations).toEqual(
      repositoryCatalog.organizations,
    )
    expect(result.current.filteredOrganizations).toEqual([
      repositoryCatalog.organizations[0],
    ])
    expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    expect(result.current.catalogError).toBeNull()
    expect(clearGitHubRefreshAttempts).toHaveBeenCalledTimes(1)
    expect(handleGitHubTokenMissing).not.toHaveBeenCalled()
  })

  test('reopens instantly from retained catalog data without another request', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: true,
      data: repositoryCatalog,
    })
    const { result, rerender } = renderHook(
      ({ isOpen }) => useRepositoryCatalog(isOpen),
      { initialProps: { isOpen: true } },
    )
    await waitFor(() => {
      expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    })

    // Act
    rerender({ isOpen: false })
    rerender({ isOpen: true })

    // Assert
    expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
  })

  test('keeps the repository loading indicator visible until GitHub reauthentication navigates away', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: false,
      error: 'GitHub token not found. Please sign in again.',
      errorCode: 'GITHUB_TOKEN_MISSING',
    })

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(true))

    // Assert
    await waitFor(() => {
      expect(handleGitHubTokenMissing).toHaveBeenCalledWith('/board/board-1')
    })
    expect(result.current.isLoadingCatalog).toBe(true)
    expect(result.current.catalogError).toBeNull()
    expect(clearGitHubRefreshAttempts).not.toHaveBeenCalled()
  })

  test('a stage that is still being saved goes to the server before the picker leaves for GitHub', async () => {
    // Arrange
    const { promise: answer, resolve: store } = Promise.withResolvers<void>()
    void settleSave(answer)
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: false,
      error: 'GitHub token not found. Please sign in again.',
      errorCode: 'GITHUB_TOKEN_MISSING',
    })

    // Act and assert
    await act(async () => renderHook(() => useRepositoryCatalog(true)))
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
    expect(handleGitHubTokenMissing).not.toHaveBeenCalled()

    store()
    await waitFor(() =>
      expect(handleGitHubTokenMissing).toHaveBeenCalledWith('/board/board-1'),
    )
  })

  test('carries the selected column and full board destination through GitHub reauthentication', async () => {
    // Arrange
    window.history.replaceState({}, '', '/board/board-1?view=compact#cards')
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: false,
      error: 'GitHub token not found. Please sign in again.',
      errorCode: 'GITHUB_TOKEN_MISSING',
    })

    // Act
    const { result } = renderHook(() =>
      useRepositoryCatalog(true, toStatusListId('status-2')),
    )

    // Assert
    await waitFor(() => {
      expect(handleGitHubTokenMissing).toHaveBeenCalledWith(
        '/board/board-1?view=compact&addRepositoryTo=status-2#cards',
      )
    })
    expect(result.current.isLoadingCatalog).toBe(true)
    expect(result.current.catalogError).toBeNull()
  })

  test.each([
    { isOpen: true, expected: '/board/board-1?addRepositoryTo=status-2' },
    { isOpen: false, expected: '/board/board-1' },
  ])(
    'respects the latest picker intent when authentication resolves ($isOpen)',
    async ({ isOpen, expected }) => {
      // Arrange
      const pending =
        Promise.withResolvers<
          Awaited<ReturnType<typeof getAuthenticatedRepositoryCatalog>>
        >()
      vi.mocked(getAuthenticatedRepositoryCatalog).mockReturnValue(
        pending.promise,
      )
      const { rerender } = renderHook(
        ({ open, status }) =>
          useRepositoryCatalog(open, toStatusListId(status)),
        { initialProps: { open: true, status: 'status-1' } },
      )

      // Act
      rerender({ open: isOpen, status: 'status-2' })
      await act(async () =>
        pending.resolve({
          success: false,
          error: 'Token missing',
          errorCode: 'GITHUB_TOKEN_MISSING',
        }),
      )

      // Assert
      expect(handleGitHubTokenMissing).toHaveBeenCalledWith(expected)
      expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
    },
  )

  test('shows an authentication error instead of repeating OAuth when the resumed picker still lacks a token', async () => {
    // Arrange
    window.history.replaceState(
      {},
      '',
      '/board/board-1?addRepositoryTo=status-2',
    )
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: false,
      error: 'Token missing',
      errorCode: 'GITHUB_TOKEN_MISSING',
    })

    // Act
    const { result } = renderHook(() =>
      useRepositoryCatalog(true, toStatusListId('status-2')),
    )

    // Assert
    await waitFor(() =>
      expect(result.current.catalogError).toBe('Token missing'),
    )
    expect(result.current.isLoadingCatalog).toBe(false)
    expect(handleGitHubTokenMissing).not.toHaveBeenCalled()
  })

  test.each([true, false])(
    'authenticates past a stale return marker while respecting current open intent (%s)',
    async (isOpen) => {
      // Arrange
      window.history.replaceState(
        {},
        '',
        '/board/board-1?view=compact&addRepositoryTo=deleted-status#cards',
      )
      const pending =
        Promise.withResolvers<
          Awaited<ReturnType<typeof getAuthenticatedRepositoryCatalog>>
        >()
      vi.mocked(getAuthenticatedRepositoryCatalog).mockReturnValue(
        pending.promise,
      )
      const { rerender } = renderHook(
        ({ open }) => useRepositoryCatalog(open, toStatusListId('status-1')),
        { initialProps: { open: true } },
      )

      // Act
      rerender({ open: isOpen })
      await act(async () =>
        pending.resolve({
          success: false,
          error: 'Token missing',
          errorCode: 'GITHUB_TOKEN_MISSING',
        }),
      )

      // Assert
      expect(handleGitHubTokenMissing).toHaveBeenCalledWith(
        isOpen
          ? '/board/board-1?view=compact&addRepositoryTo=status-1#cards'
          : '/board/board-1?view=compact#cards',
      )
    },
  )

  test.each([true, false])(
    'prevents repeated OAuth after a resumed request changes target or closes (%s)',
    async (isOpen) => {
      // Arrange
      window.history.replaceState(
        {},
        '',
        '/board/board-1?addRepositoryTo=status-2',
      )
      const pending =
        Promise.withResolvers<
          Awaited<ReturnType<typeof getAuthenticatedRepositoryCatalog>>
        >()
      vi.mocked(getAuthenticatedRepositoryCatalog).mockReturnValue(
        pending.promise,
      )
      const { result, rerender } = renderHook(
        ({ open, status }) =>
          useRepositoryCatalog(open, toStatusListId(status)),
        { initialProps: { open: true, status: 'status-2' } },
      )

      // Act
      // Closing the picker consumes its marker before the pending response arrives.
      if (!isOpen) window.history.replaceState(null, '', '/board/board-1')
      rerender({ open: isOpen, status: 'status-3' })
      await act(async () =>
        pending.resolve({
          success: false,
          error: 'Token missing',
          errorCode: 'GITHUB_TOKEN_MISSING',
        }),
      )

      // Assert
      expect(handleGitHubTokenMissing).not.toHaveBeenCalled()
      expect(result.current.catalogError).toBe('Token missing')
      expect(result.current.isLoadingCatalog).toBe(false)
      expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
    },
  )

  test('shows the authentication error when an iframe cannot run the refresh flow', async () => {
    // Arrange
    vi.mocked(handleGitHubTokenMissing).mockReturnValue(false)
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: false,
      error: 'GitHub token not found. Please sign in again.',
      errorCode: 'GITHUB_TOKEN_MISSING',
    })

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(true))

    // Assert
    await waitFor(() => {
      expect(result.current.catalogError).toBe(
        'GitHub token not found. Please sign in again.',
      )
    })
    expect(handleGitHubTokenMissing).toHaveBeenCalledWith('/board/board-1')
    expect(result.current.isLoadingCatalog).toBe(false)
    expect(result.current.userRepos).toEqual([])
  })

  test('asks for the catalog once when React replays the opening effect', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog).mockResolvedValue({
      success: true,
      data: repositoryCatalog,
    })

    // Act
    const { result } = renderHook(() => useRepositoryCatalog(true), {
      reactStrictMode: true,
    })

    // Assert
    await waitFor(() => {
      expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    })
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(1)
    expect(result.current.catalogError).toBeNull()
  })

  test('keeps the latest opening when an earlier catalog request answers afterwards', async () => {
    // Arrange
    const earlierRequest =
      Promise.withResolvers<
        Awaited<ReturnType<typeof getAuthenticatedRepositoryCatalog>>
      >()
    const latestRequest =
      Promise.withResolvers<
        Awaited<ReturnType<typeof getAuthenticatedRepositoryCatalog>>
      >()
    vi.mocked(getAuthenticatedRepositoryCatalog)
      .mockReturnValueOnce(earlierRequest.promise)
      .mockReturnValueOnce(latestRequest.promise)
    const { result, rerender } = renderHook(
      ({ isOpen }) => useRepositoryCatalog(isOpen),
      { initialProps: { isOpen: true } },
    )

    // Act: close and open again before either request answers, then deliver the older one last
    rerender({ isOpen: false })
    rerender({ isOpen: true })
    await act(async () => {
      latestRequest.resolve({ success: true, data: repositoryCatalog })
    })
    await act(async () => {
      earlierRequest.resolve({
        success: false,
        error: 'Token missing',
        errorCode: 'GITHUB_TOKEN_MISSING',
      })
    })

    // Assert
    expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    expect(result.current.catalogError).toBeNull()
    expect(result.current.isLoadingCatalog).toBe(false)
    expect(handleGitHubTokenMissing).not.toHaveBeenCalled()
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(2)
  })

  test('retries a generic failure after the picker closes and opens again', async () => {
    // Arrange
    vi.mocked(getAuthenticatedRepositoryCatalog)
      .mockResolvedValueOnce({
        success: false,
        error: 'GitHub API unavailable',
      })
      .mockResolvedValueOnce({
        success: true,
        data: repositoryCatalog,
      })
    const { result, rerender } = renderHook(
      ({ isOpen }) => useRepositoryCatalog(isOpen),
      { initialProps: { isOpen: true } },
    )
    await waitFor(() => {
      expect(result.current.catalogError).toBe('GitHub API unavailable')
    })

    // Act
    rerender({ isOpen: false })
    rerender({ isOpen: true })

    // Assert
    await waitFor(() => {
      expect(result.current.userRepos).toEqual(repositoryCatalog.repositories)
    })
    expect(result.current.catalogError).toBeNull()
    expect(getAuthenticatedRepositoryCatalog).toHaveBeenCalledTimes(2)
    expect(clearGitHubRefreshAttempts).toHaveBeenCalledTimes(1)
    expect(handleGitHubTokenMissing).not.toHaveBeenCalled()
  })
})
