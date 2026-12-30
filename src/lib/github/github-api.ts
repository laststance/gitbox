/**
 * Asks the GitHub API, on the server only.
 *
 * {@link getGitHubToken} reads the token of the signed-in user, and
 * {@link fetchGitHub} sends one request with it. `server-only` makes
 * `pnpm build` fail when a Client Component imports this file, also through
 * another one.
 *
 * @see https://docs.github.com/en/rest
 */

import 'server-only'

import { readGitHubTokenCookie } from '@/lib/constants/cookies'
import {
  GITHUB_API_ACCEPT_HEADER,
  GITHUB_API_BASE_URL,
  GITHUB_API_TIMEOUT_MS,
  GITHUB_API_USER_AGENT,
  GITHUB_API_VERSION,
  GITHUB_E2E_MOCK_TOKEN,
} from '@/lib/constants/github'

/**
 * GitHub refused a request, or gave no usable answer.
 *
 * Holds no header and no token. {@link fetchGitHub} throws it and nothing
 * else, so its callers ask for this class and read `status`.
 *
 * @example
 * error instanceof GitHubRequestError && error.status === 401 // => sign in again
 */
export class GitHubRequestError extends Error {
  /** `null` without an answer, and for a 2xx answer that is not JSON. */
  readonly status: number | null
  /** The `message` GitHub sent with a refusal. The picker shows it. */
  readonly githubMessage: string | null

  constructor(
    status: number | null,
    githubMessage: string | null,
    options?: ErrorOptions,
  ) {
    super(
      status === null
        ? 'GitHub gave no usable answer'
        : `GitHub refused a request with status ${status}`,
      options,
    )
    this.name = 'GitHubRequestError'
    this.status = status
    this.githubMessage = githubMessage
  }
}

/**
 * Detects the explicit E2E environment so only MSW-backed runs receive a mock token.
 * @returns Whether both MSW and APP_ENV test flags are enabled.
 * @example
 * isE2ETestMode() // => true when NEXT_PUBLIC_ENABLE_MSW_MOCK=true and APP_ENV=test
 */
function isE2ETestMode(): boolean {
  // Require BOTH flags to be set explicitly. NODE_ENV is not a reliable
  // signal — Vitest/Jest default NODE_ENV to 'test' and would otherwise
  // turn on the mock-token path unintentionally.
  return (
    process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK === 'true' &&
    process.env.APP_ENV === 'test'
  )
}

/**
 * Reads the GitHub token before cached loaders run so request APIs never execute inside a cache scope.
 *
 * In E2E mode it is the mock token. A spec that needs another answer from the
 * mock GitHub sets the token cookie to the mock token with a suffix
 * (`e2e/helpers/github-scenario.ts`); any other cookie is left alone there.
 *
 * @returns The real cookie token, the E2E mock token, or null when unauthenticated.
 * @example
 * const token = await getGitHubToken() // => 'gho_…' | null
 */
export async function getGitHubToken(): Promise<string | null> {
  const stored = await readGitHubTokenCookie()
  if (isE2ETestMode()) {
    return stored?.value.startsWith(GITHUB_E2E_MOCK_TOKEN)
      ? stored.value
      : GITHUB_E2E_MOCK_TOKEN
  }

  return stored?.value ?? null
}

/**
 * Sends one request to GitHub. With `body` it is a POST.
 *
 * It reads no cookie and deletes none: the caller hands in the token, also
 * inside a cache scope, and decides what a refusal means. Called by the
 * catalog, by the readers of one repository and by
 * {@link readRepositoryNodes}.
 *
 * @param token - GitHub token to send.
 * @param path - Path on `api.github.com`, with its query. Encode the names in it.
 * @param body - Sent as JSON, for GraphQL.
 * @returns The JSON body GitHub answered with. Its shape is not checked.
 * @throws {@link GitHubRequestError}, and no other error: for a status outside
 *   2xx, a failed request, no answer within {@link GITHUB_API_TIMEOUT_MS}, and
 *   a body that breaks off or is not JSON.
 * @example
 * const user = await fetchGitHub<GitHubUser>(token, '/user')
 * const answer = await fetchGitHub<unknown>(token, '/graphql', { query, variables })
 */
export async function fetchGitHub<T>(
  token: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const hasBody = body !== undefined
  let response: Response
  try {
    response = await fetch(`${GITHUB_API_BASE_URL}${path}`, {
      method: hasBody ? 'POST' : 'GET',
      headers: {
        Accept: GITHUB_API_ACCEPT_HEADER,
        'User-Agent': GITHUB_API_USER_AGENT,
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
        Authorization: `Bearer ${token}`,
        // Without it `fetch` calls a string `text/plain`
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      },
      body: hasBody ? JSON.stringify(body) : undefined,
      // Next.js can keep an answer of `fetch`, and this one is one user's
      cache: 'no-store',
      signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS),
    })
  } catch (error) {
    // `fetch` quotes a header it cannot send, and one of them holds the token
    const cause = String(error).includes(token.trim()) ? undefined : error
    throw new GitHubRequestError(null, null, { cause })
  }

  if (!response.ok) {
    throw new GitHubRequestError(
      response.status,
      await readGitHubMessage(response),
    )
  }

  try {
    const answer: T = await response.json()
    return answer
  } catch {
    // Without a cause: the error of a broken JSON quotes the body, which can
    // name a private repository
    throw new GitHubRequestError(null, null)
  }
}

/**
 * Reads why GitHub refused a request. {@link fetchGitHub} calls it for a
 * status outside 2xx, which counts whatever the body is.
 *
 * @param response - The refusal, with its body unread.
 * @returns GitHub's `message`, or `null` for a body without one.
 * @example
 * await readGitHubMessage(Response.json({ message: 'Bad credentials' })) // => 'Bad credentials'
 * await readGitHubMessage(new Response('<html>'))                        // => null
 */
async function readGitHubMessage(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    return typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof body.message === 'string'
      ? body.message
      : null
  } catch {
    return null
  }
}
