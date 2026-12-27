/**
 * GitHub API Mock Handlers
 *
 * MSW handlers for GitHub REST API endpoints.
 * Provides mock data for user, repositories, and organizations.
 *
 * @see https://docs.github.com/en/rest
 */
import { http, HttpResponse, type HttpHandler } from 'msw/http'
import { delay } from 'msw/utils/delay'

import {
  GITHUB_API_URL,
  getSearchParams,
  mockGitHubUser,
  mockGitHubRepos,
  mockGitHubOrgs,
  mockManyGitHubRepos,
  mockOpenWork,
  mockPublicRepoOfAnotherUser,
  mockRenamedRepositories,
  mockRepositoryWithLongName,
} from './data'

/**
 * Returns a 401 response matching GitHub's shape when no Bearer token is present.
 * Returns null when the request is authenticated.
 */
function requireBearerAuth(request: Request) {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return HttpResponse.json(
      { message: 'Requires authentication' },
      { status: 401 },
    )
  }
  return null
}

/**
 * Whether a spec asked for a special answer. It puts a suffix on the mock
 * token ({@link getGitHubToken}), so the page of that spec gets it alone.
 *
 * - `token-rejected`: GitHub does not know the token any more
 * - `many-repositories`: 60 repositories, more than a page of rows
 * - `long-name`: one repository more, with a name of 100 letters
 * - `counts-held`: the counts of issues and pull requests do not arrive
 * - `counts-failing`: GitHub answers the counts with an error
 * - `list-failing`: GitHub answers the list of repositories with an error
 *
 * @see e2e/helpers/github-scenario.ts
 */
function hasScenario(request: Request, scenario: string): boolean {
  return request.headers.get('Authorization')?.endsWith(`.${scenario}`) ?? false
}

/** Longer than any request waits ({@link GITHUB_API_TIMEOUT_MS} is 10 s). */
const HELD_ANSWER_MS = 30_000

export const githubApiHandlers: HttpHandler[] = [
  http.get(`${GITHUB_API_URL}/user`, ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized
    if (hasScenario(request, 'token-rejected')) {
      return HttpResponse.json({ message: 'Bad credentials' }, { status: 401 })
    }
    return HttpResponse.json(mockGitHubUser)
  }),

  http.get(`${GITHUB_API_URL}/user/repos`, ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized
    if (hasScenario(request, 'list-failing')) {
      return HttpResponse.json({ message: 'Server Error' }, { status: 500 })
    }

    const params = getSearchParams(request)
    const sort = params.get('sort') || 'updated'
    const perPage = parseInt(params.get('per_page') || '30', 10)
    const page = parseInt(params.get('page') || '1', 10)

    const repos = [
      ...mockGitHubRepos,
      ...(hasScenario(request, 'many-repositories') ? mockManyGitHubRepos : []),
      ...(hasScenario(request, 'long-name')
        ? [mockRepositoryWithLongName]
        : []),
    ]

    switch (sort) {
      case 'updated':
      case 'pushed':
        repos.sort(
          (a, b) =>
            new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        )
        break
      case 'created':
        repos.sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        )
        break
      case 'full_name':
        repos.sort((a, b) => a.full_name.localeCompare(b.full_name))
        break
    }

    const start = (page - 1) * perPage
    return HttpResponse.json(repos.slice(start, start + perPage))
  }),

  http.get(`${GITHUB_API_URL}/user/orgs`, ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized
    return HttpResponse.json(mockGitHubOrgs)
  }),

  http.get(`${GITHUB_API_URL}/orgs/:org/repos`, ({ params, request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized

    const { org } = params
    const searchParams = getSearchParams(request)
    const perPage = parseInt(searchParams.get('per_page') || '30', 10)
    const page = parseInt(searchParams.get('page') || '1', 10)

    const orgRepos = mockGitHubRepos.filter((repo) => repo.owner.login === org)
    const start = (page - 1) * perPage
    return HttpResponse.json(orgRepos.slice(start, start + perPage))
  }),

  http.get(`${GITHUB_API_URL}/repos/:owner/:repo`, ({ params, request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized

    const { owner, repo } = params
    const askedName = `${owner}/${repo}`
    const fullName = mockRenamedRepositories[askedName] ?? askedName
    const foundRepo = [...mockGitHubRepos, mockPublicRepoOfAnotherUser].find(
      (r) => r.full_name === fullName,
    )

    if (!foundRepo) {
      return HttpResponse.json({ message: 'Not Found' }, { status: 404 })
    }

    return HttpResponse.json(foundRepo)
  }),

  // A repository of a card that is not in the catalog
  http.get(`${GITHUB_API_URL}/repositories/:id`, ({ params, request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized

    const foundRepo = [...mockGitHubRepos, mockPublicRepoOfAnotherUser].find(
      ({ id }) => id === Number(params.id),
    )
    return foundRepo
      ? HttpResponse.json(foundRepo)
      : HttpResponse.json({ message: 'Not Found' }, { status: 404 })
  }),

  // The one GraphQL query of the app: readOpenWorkCounts
  http.post(`${GITHUB_API_URL}/graphql`, async ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized
    if (hasScenario(request, 'counts-failing')) {
      return HttpResponse.json({ message: 'Bad Gateway' }, { status: 502 })
    }
    if (hasScenario(request, 'counts-held')) await delay(HELD_ANSWER_MS)

    const { variables } = (await request.json()) as {
      variables: { ids: string[] }
    }
    const repos = [
      ...mockGitHubRepos,
      ...mockManyGitHubRepos,
      mockPublicRepoOfAnotherUser,
    ]
    return HttpResponse.json({
      data: {
        nodes: variables.ids.map((id) => {
          const repo = repos.find(({ node_id }) => node_id === id)
          if (!repo) return null
          const { issues, pullRequests } = mockOpenWork[id] ?? {
            issues: 0,
            pullRequests: 0,
          }
          return {
            databaseId: repo.id,
            pushedAt: repo.pushed_at,
            issues: { totalCount: issues },
            pullRequests: { totalCount: pullRequests },
          }
        }),
      },
    })
  }),

  http.get(`${GITHUB_API_URL}/search/repositories`, ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized

    const params = getSearchParams(request)
    const query = params.get('q') || ''

    // Simple search filter
    const items = mockGitHubRepos.filter(
      (repo) =>
        repo.name.toLowerCase().includes(query.toLowerCase()) ||
        (repo.description?.toLowerCase().includes(query.toLowerCase()) ??
          false),
    )

    return HttpResponse.json({
      total_count: items.length,
      incomplete_results: false,
      items,
    })
  }),
]
