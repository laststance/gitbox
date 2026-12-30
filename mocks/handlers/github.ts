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
  mockAnsweredIssueIds,
  mockFailingDefaultBranches,
  mockGitHubUser,
  mockGitHubRepos,
  mockGitHubOrgs,
  mockManyGitHubRepos,
  mockOpenWork,
  mockPublicRepoOfAnotherUser,
  mockRenamedRepositories,
  mockRepositoryWithLongName,
  mockVigilAnswers,
  mockVigilRepos,
  toMockVigilAnswer,
  toQuietDefaultBranch,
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
 * - `ci-failing`: CI fails for two repositories, and bots pushed to three
 * - `ci-held`: CI and the last human commits do not arrive
 * - `ci-unanswered`: GitHub answers them with an error
 * - `ci-refused`: the token may not read the checks of one repository
 * - `list-failing`: GitHub answers the list of repositories with an error
 * - `vigil-lanes`: seven repositories more, for the lanes of the page `/vigil`
 * - `vigil-unanswered`: GitHub answers the commits of that page with an error
 *
 * @see e2e/helpers/github-scenario.ts
 */
function hasScenario(request: Request, scenario: string): boolean {
  return request.headers.get('Authorization')?.endsWith(`.${scenario}`) ?? false
}

/** Longer than any request waits ({@link GITHUB_API_TIMEOUT_MS} is 10 s). */
const HELD_ANSWER_MS = 30_000

/** `testuser/private-project`, in the scenario `ci-refused`. */
const MOCK_ID_WITH_REFUSED_CHECKS = 'R_kgDOGq0qMz'

/**
 * Answers one of the queries of the page `/vigil`, by its name.
 *
 * @param ids - The repositories, or the issues of `VigilReplies`.
 */
function answerVigilQuery(
  request: Request,
  query: string,
  ids: readonly string[],
): Response {
  const name = /^query (\w+)/.exec(query)?.[1]
  if (name === 'VigilCommits' && hasScenario(request, 'vigil-unanswered')) {
    return HttpResponse.json({ message: 'Bad Gateway' }, { status: 502 })
  }
  if (name === 'VigilReplies') {
    return HttpResponse.json({
      data: {
        nodes: ids.map((id) => ({
          id,
          comments: {
            nodes: mockAnsweredIssueIds.has(id)
              ? [{ authorAssociation: 'OWNER' }]
              : [],
          },
        })),
      },
    })
  }

  const repos = [
    ...mockGitHubRepos,
    ...mockManyGitHubRepos,
    ...mockVigilRepos,
    mockRepositoryWithLongName,
  ]
  return HttpResponse.json({
    data: {
      nodes: ids.map((id) => {
        const repo = repos.find(({ node_id }) => node_id === id)
        if (!repo) return null
        const answer = {
          ...toMockVigilAnswer(repo.pushed_at),
          ...mockVigilAnswers[id],
        }
        if (name === 'VigilChecks') {
          return {
            databaseId: repo.id,
            defaultBranchRef: {
              target: {
                statusCheckRollup: answer.statusCheckRollup,
                checkSuites: {
                  nodes: answer.runs.map((run) => ({
                    conclusion: run.conclusion,
                    status: 'COMPLETED',
                    createdAt: run.createdAt,
                    workflowRun: {
                      event: run.event,
                      workflow: { name: run.name },
                    },
                  })),
                },
              },
            },
          }
        }
        if (name === 'VigilCommits') {
          return {
            databaseId: repo.id,
            pushedAt: repo.pushed_at,
            defaultBranchRef: {
              target: {
                history: {
                  totalCount: answer.commits.length,
                  nodes: answer.commits.map((commit, index) => ({
                    ...commit,
                    // Not the same words twice: that would be a sweep
                    messageHeadline: `feat: change ${index} of ${repo.name}`,
                  })),
                },
              },
            },
          }
        }
        return {
          databaseId: repo.id,
          issues: {
            nodes: answer.issues.map((issue) => ({
              id: issue.id,
              createdAt: issue.createdAt,
              authorAssociation: 'NONE',
              author: { login: 'visitor', __typename: 'User' },
            })),
          },
          pullRequests: {
            nodes: Array.from(
              { length: answer.outsidePullRequestCount },
              () => ({
                authorAssociation: 'NONE',
                author: { login: 'visitor', __typename: 'User' },
              }),
            ),
          },
        }
      }),
    },
  })
}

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
      ...(hasScenario(request, 'vigil-lanes') ? mockVigilRepos : []),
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
    if (hasScenario(request, 'token-rejected')) {
      return HttpResponse.json({ message: 'Bad credentials' }, { status: 401 })
    }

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

  // The GraphQL queries of the app: readOpenWorkCounts, readDefaultBranches and
  // the four of readVigilFacts
  http.post(`${GITHUB_API_URL}/graphql`, async ({ request }) => {
    const unauthorized = requireBearerAuth(request)
    if (unauthorized) return unauthorized

    const { query, variables } = (await request.json()) as {
      query: string
      variables: { ids: string[] }
    }
    if (query.startsWith('query Vigil')) {
      return answerVigilQuery(request, query, variables.ids)
    }
    const isAboutBranches = query.startsWith('query DefaultBranches')
    if (
      hasScenario(request, isAboutBranches ? 'ci-unanswered' : 'counts-failing')
    ) {
      return HttpResponse.json({ message: 'Bad Gateway' }, { status: 502 })
    }
    if (hasScenario(request, isAboutBranches ? 'ci-held' : 'counts-held')) {
      await delay(HELD_ANSWER_MS)
    }

    const repos = [
      ...mockGitHubRepos,
      ...mockManyGitHubRepos,
      ...mockVigilRepos,
      mockPublicRepoOfAnotherUser,
    ]
    const refusedIndex = hasScenario(request, 'ci-refused')
      ? variables.ids.indexOf(MOCK_ID_WITH_REFUSED_CHECKS)
      : -1
    return HttpResponse.json({
      data: {
        nodes: variables.ids.map((id) => {
          const repo = repos.find(({ node_id }) => node_id === id)
          if (!repo) return null
          if (isAboutBranches) {
            const branch =
              (hasScenario(request, 'ci-failing') &&
                mockFailingDefaultBranches[id]) ||
              toQuietDefaultBranch(repo.pushed_at)
            return {
              databaseId: repo.id,
              defaultBranchRef: {
                target: {
                  statusCheckRollup: branch.statusCheckRollup,
                  history: { nodes: branch.commits },
                },
              },
            }
          }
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
      // As GitHub does it: the part that was refused is null, and this says so
      ...(isAboutBranches &&
        refusedIndex !== -1 && {
          errors: [
            {
              type: 'FORBIDDEN',
              path: [
                'nodes',
                refusedIndex,
                'defaultBranchRef',
                'target',
                'statusCheckRollup',
              ],
              message: 'Resource not accessible by integration',
            },
          ],
        }),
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
