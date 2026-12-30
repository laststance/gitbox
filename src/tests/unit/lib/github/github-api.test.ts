/**
 * Unit Tests: requests to the GitHub API
 *
 * `fetch` is replaced and answers with real `Response` objects, so a status
 * that nobody checked comes back as data here as it would from GitHub.
 *
 * @see src/lib/github/github-api.ts
 */

import { inspect } from 'node:util'

import { cookies } from 'next/headers'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { fetchGitHub, GitHubRequestError } from '@/lib/github/github-api'

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}))

describe('getGitHubToken', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.resetModules()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.clearAllMocks()
  })

  test('returns the MSW token only when the explicit E2E flags are enabled', async () => {
    // Arrange
    process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
    process.env.APP_ENV = 'test'
    const cookieStore = {
      get: vi.fn().mockReturnValue({ value: 'real-github-token' }),
    }
    vi.mocked(cookies).mockResolvedValue(cookieStore as never)
    vi.resetModules()
    const { getGitHubToken } = await import('@/lib/github/github-api')

    // Act
    const token = await getGitHubToken()

    // Assert
    expect(token).toBe('mock-github-provider-token-for-testing')
  })

  test('a spec picks another answer of the mock GitHub with a suffix on the MSW token', async () => {
    // Arrange
    process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
    process.env.APP_ENV = 'test'
    const cookieStore = {
      get: vi.fn().mockReturnValue({
        value: 'mock-github-provider-token-for-testing.counts-held',
      }),
    }
    vi.mocked(cookies).mockResolvedValue(cookieStore as never)
    vi.resetModules()
    const { getGitHubToken } = await import('@/lib/github/github-api')

    // Act
    const token = await getGitHubToken()

    // Assert
    expect(token).toBe('mock-github-provider-token-for-testing.counts-held')
  })

  test('returns the provider token from the request cookie in production', async () => {
    // Arrange
    process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'false'
    process.env.APP_ENV = 'production'
    const cookieStore = {
      get: vi.fn().mockReturnValue({ value: 'real-github-token' }),
    }
    vi.mocked(cookies).mockResolvedValue(cookieStore as never)
    vi.resetModules()
    const { getGitHubToken } = await import('@/lib/github/github-api')

    // Act
    const token = await getGitHubToken()

    // Assert
    expect(token).toBe('real-github-token')
    expect(cookieStore.get).toHaveBeenCalledTimes(1)
  })

  test('returns no MSW token when NODE_ENV alone says test', async () => {
    // Arrange: Vitest sets NODE_ENV to 'test' by itself. Assigning `undefined`
    // to APP_ENV would leave the string 'undefined' there
    process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
    delete process.env.APP_ENV
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'test'
    const cookieStore = { get: vi.fn().mockReturnValue(undefined) }
    vi.mocked(cookies).mockResolvedValue(cookieStore as never)
    vi.resetModules()
    const { getGitHubToken } = await import('@/lib/github/github-api')

    // Act
    const token = await getGitHubToken()

    // Assert
    expect(token).toBeNull()
  })
})

describe('fetchGitHub', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** Sends a request that fails, and hands back what it threw. */
  const failRequest = async (token = 'fake-token'): Promise<unknown> =>
    fetchGitHub(token, '/user').catch((thrown: unknown) => thrown)

  // Value: protects=GitHub gets the token, its media type and the version of the API, and Next.js keeps no answer of one user; fails_when=a header or `no-store` is missing; why_new=an instance of a library held the headers; seam=fetch replaced; no_claim=that GitHub accepts the request
  test('asks GitHub as the user, and lets Next.js keep no answer', async () => {
    // Arrange
    fetchMock.mockResolvedValue(Response.json([{ login: 'laststance' }]))

    // Act
    const answer = await fetchGitHub<{ login: string }[]>(
      'fake-token',
      '/user/orgs?per_page=100&page=1',
    )

    // Assert
    expect(answer).toEqual([{ login: 'laststance' }])
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.github.com/user/orgs?per_page=100&page=1',
      {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'GitBox-App',
          'X-GitHub-Api-Version': '2026-03-10',
          Authorization: 'Bearer fake-token',
        },
        body: undefined,
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      },
    )
  })

  // Value: protects=GitHub reads a GraphQL query as JSON; fails_when=the body goes out as `text/plain`, which is what `fetch` calls a string; why_new=the library set the type by itself; seam=fetch replaced; no_claim=that GitHub accepts the query
  test('sends a GraphQL query as JSON', async () => {
    // Arrange
    fetchMock.mockResolvedValue(Response.json({ data: { nodes: [] } }))

    // Act
    const answer = await fetchGitHub<unknown>('fake-token', '/graphql', {
      query: 'query OpenWork { nodes }',
      variables: { ids: ['R_7'] },
    })

    // Assert
    expect(answer).toEqual({ data: { nodes: [] } })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.github.com/graphql',
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'GitBox-App',
          'X-GitHub-Api-Version': '2026-03-10',
          Authorization: 'Bearer fake-token',
          'Content-Type': 'application/json',
        },
        body: '{"query":"query OpenWork { nodes }","variables":{"ids":["R_7"]}}',
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      },
    )
  })

  // Value: protects=callers can tell a refused token, a rate limit, a missing repository and an outage apart; fails_when=a refusal comes back as data, because `fetch` does not throw for one; why_new=the library threw by itself; seam=fetch replaced; no_claim=what each caller makes of a status
  test.each([
    [401, 'Bad credentials'],
    [403, 'API rate limit exceeded for user ID 1.'],
    [404, 'Not Found'],
    [500, 'Server Error'],
  ])(
    'a refusal with the status %i is an error with the words of GitHub',
    async (status, message) => {
      // Arrange
      fetchMock.mockResolvedValue(Response.json({ message }, { status }))

      // Act
      const error = await failRequest()

      // Assert
      expect(error).toBeInstanceOf(GitHubRequestError)
      expect(error).toMatchObject({ status, githubMessage: message })
    },
  )

  test.each([
    ['a page of HTML', '<html>Bad Gateway</html>'],
    ['nothing', ''],
    ['JSON without a message', '{"errors":[]}'],
    ['a message that is no text', '{"message":{"code":1}}'],
    ['null', 'null'],
  ])('a refusal keeps its status when its body is %s', async (_what, body) => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(body, { status: 502 }))

    // Act
    const error = await failRequest()

    // Assert
    expect(error).toBeInstanceOf(GitHubRequestError)
    expect(error).toMatchObject({ status: 502, githubMessage: null })
  })

  // Value: protects=a request without a usable answer counts as none, whatever broke; fails_when=one of these comes back as data or as an error of another class, which callers do not read; why_new=`fetch` throws three kinds of errors, and `json()` more; seam=fetch replaced; no_claim=that ten seconds are enough
  test.each<[string, () => Promise<Response>]>([
    [
      'the network fails',
      async () => Promise.reject(new TypeError('fetch failed')),
    ],
    [
      'the time is up',
      async () =>
        Promise.reject(
          new DOMException(
            'The operation was aborted due to timeout',
            'TimeoutError',
          ),
        ),
    ],
    [
      'the answer is not JSON',
      async () => Promise.resolve(new Response('<html>')),
    ],
    ['the answer is empty', async () => Promise.resolve(new Response(''))],
    [
      'the answer breaks off',
      async () =>
        Promise.resolve(
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('{"login":'))
                controller.error(new TypeError('terminated'))
              },
            }),
          ),
        ),
    ],
  ])('there is no status when %s', async (_what, answer) => {
    // Arrange
    fetchMock.mockImplementation(answer)

    // Act
    const error = await failRequest()

    // Assert
    expect(error).toBeInstanceOf(GitHubRequestError)
    expect(error).toMatchObject({ status: null, githubMessage: null })
  })

  test('keeps the error of a failed request as the cause', async () => {
    // Arrange
    const networkError = new TypeError('fetch failed')
    fetchMock.mockRejectedValue(networkError)

    // Act
    const error = await failRequest()

    // Assert
    expect(error).toHaveProperty('cause', networkError)
  })

  test('gives GitHub ten seconds to answer', async () => {
    // Arrange
    const timeLimit = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValue(Response.json({}))

    // Act
    await fetchGitHub('fake-token', '/user')

    // Assert
    expect(timeLimit).toHaveBeenCalledExactlyOnceWith(10_000)
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(
      timeLimit.mock.results[0]?.value,
    )
  })

  // Value: protects=the token stays out of logs and Sentry, whatever prints the error; fails_when=the error or its cause holds the token; why_new=`fetch` quotes a header it cannot send, and callers pass the error on; seam=fetch replaced, with the words Node.js uses; no_claim=what Sentry gets of a request
  test.each<[string, string, () => Promise<Response>]>([
    [
      'a refusal',
      'gho_secret',
      async () =>
        Promise.resolve(
          Response.json({ message: 'Bad credentials' }, { status: 401 }),
        ),
    ],
    [
      'a failed request',
      'gho_secret',
      async () => Promise.reject(new TypeError('fetch failed')),
    ],
    [
      'a token that cannot be sent',
      'gho_\nsecret\n',
      async () =>
        Promise.reject(
          new TypeError(
            'Headers.append: "Bearer gho_\nsecret" is an invalid header value.',
          ),
        ),
    ],
  ])('the error of %s holds no token', async (_what, token, answer) => {
    // Arrange
    fetchMock.mockImplementation(answer)

    // Act
    const error = await failRequest(token)

    // Assert
    expect(error).toBeInstanceOf(GitHubRequestError)
    expect(inspect(error, { depth: null, showHidden: true })).not.toContain(
      'secret',
    )
  })

  // Value: protects=the name of a private repository stays out of logs and Sentry; fails_when=the error of `json()`, which quotes the body, goes along as the cause; why_new=the library returned such a body as text; seam=fetch replaced; no_claim=what callers log
  test('the error of an answer that is not JSON quotes nothing of it', async () => {
    // Arrange: ten letters, because the error quotes no more of a long body
    fetchMock.mockResolvedValue(new Response('org/secret'))

    // Act
    const error = await failRequest()

    // Assert
    expect(error).toBeInstanceOf(GitHubRequestError)
    expect(inspect(error, { depth: null, showHidden: true })).not.toContain(
      'org/secret',
    )
  })
})
