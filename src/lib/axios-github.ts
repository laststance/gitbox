/**
 * GitHub API Axios Instance
 *
 * Configured axios instance for GitHub REST API calls in Server Actions.
 * Handles authentication via request interceptor and provides consistent
 * error handling across all GitHub API operations.
 *
 * @see https://docs.github.com/en/rest
 */

import axios, {
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

import {
  deleteRejectedGitHubTokenCookie,
  findGitHubTokenCookieName,
  readGitHubTokenCookie,
} from '@/lib/constants/cookies'
import {
  GITHUB_API_ACCEPT_HEADER,
  GITHUB_API_BASE_URL,
  GITHUB_API_TIMEOUT_MS,
  GITHUB_API_USER_AGENT,
  GITHUB_API_VERSION,
  GITHUB_E2E_MOCK_TOKEN,
} from '@/lib/constants/github'

interface CreateGitHubAxiosOptions {
  token?: string
  clearTokenCookieOnUnauthorized?: boolean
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
 * Creates an axios instance configured for GitHub API requests.
 *
 * Features:
 * - Base URL set to GitHub API
 * - Common headers for GitHub API v3
 * - 10s timeout to prevent hanging requests
 * - Request interceptor for automatic auth token injection
 * - E2E test mode support with mock token
 *
 * @param options - Optional explicit token and 401 cookie-cleanup behavior.
 * @returns Configured AxiosInstance for GitHub API.
 *
 * @example
 * const api = createGitHubAxios({ token, clearTokenCookieOnUnauthorized: false })
 * const { data } = await api.get<GitHubUser>('/user')
 */
export function createGitHubAxios(
  options: CreateGitHubAxiosOptions = {},
): AxiosInstance {
  const { token, clearTokenCookieOnUnauthorized = true } = options
  const instance = axios.create({
    baseURL: GITHUB_API_BASE_URL,
    timeout: GITHUB_API_TIMEOUT_MS,
    headers: {
      Accept: GITHUB_API_ACCEPT_HEADER,
      'User-Agent': GITHUB_API_USER_AGENT,
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  /**
   * Request interceptor: Injects GitHub auth token into requests.
   *
   * In E2E test mode (MSW enabled), returns a mock token since:
   * 1. Cookie reading in Server Actions has known issues with Next.js + Playwright
   * 2. MSW handlers will intercept the actual API calls anyway
   *
   * @see https://github.com/mswjs/msw/issues/1644
   */
  instance.interceptors.request.use(
    async (
      config: InternalAxiosRequestConfig,
    ): Promise<InternalAxiosRequestConfig> => {
      // Explicit tokens keep cached loaders independent from request cookies.
      if (config.headers.Authorization) {
        return config
      }

      // E2E serves a fixture token and never reads the provider-token cookie.
      if (isE2ETestMode()) {
        config.headers.Authorization = `Bearer ${GITHUB_E2E_MOCK_TOKEN}`
        return config
      }

      const stored = await readGitHubTokenCookie()

      if (stored) {
        config.headers.Authorization = `Bearer ${stored.value}`
        // The 401 handler deletes this name. A later refresh lives under the next one.
        asGitHubRequestConfig(config).gitHubTokenCookieName = stored.name
      }

      return config
    },
  )

  /**
   * Response interceptor: Clears the rejected GitHub token cookie on 401.
   *
   * When the GitHub token has expired (default 8h for fine-grained tokens),
   * the API returns 401. This interceptor deletes the cookie name that
   * request sent, so the next hasGitHubToken() check can start a silent
   * refresh. A refresh that already stored a newer generation keeps it:
   * this request never names that cookie.
   */
  instance.interceptors.response.use(undefined, async (error) => {
    if (
      clearTokenCookieOnUnauthorized &&
      axios.isAxiosError(error) &&
      error.response?.status === 401
    ) {
      try {
        await deleteCookieRejectedByGitHub(error.config)
      } catch {
        // Cookie deletion may fail in certain Next.js contexts (e.g., static
        // generation). Silently ignore — the token will expire naturally.
      }
    }
    return Promise.reject(error)
  })

  return instance
}

interface GitHubRequestConfig extends InternalAxiosRequestConfig {
  gitHubTokenCookieName?: string
}

/**
 * Narrows an Axios config so the response interceptor can read the cookie name.
 *
 * @param config - The request config Axios will hand back on failure.
 * @returns The same config, with the generation name the interceptor stores.
 */
function asGitHubRequestConfig(
  config: InternalAxiosRequestConfig,
): GitHubRequestConfig {
  return config as GitHubRequestConfig
}

/**
 * Deletes the generation whose bearer GitHub rejected.
 *
 * The request interceptor records the cookie name. A 401 then deletes that
 * name and no other. Requests that never recorded one (a token passed in by
 * the caller) delete the cookie on this request that still holds the bearer.
 *
 * @param config - The failed request's config, when Axios kept it.
 * @returns Nothing. The rejected generation is deleted when its name is known.
 */
async function deleteCookieRejectedByGitHub(
  config: InternalAxiosRequestConfig | undefined,
): Promise<void> {
  const sent = bearerFromHeaders(config?.headers)
  if (!sent) return

  const captured = config
    ? asGitHubRequestConfig(config).gitHubTokenCookieName
    : undefined
  // The recorded name is the generation this request sent.
  if (captured && (await deleteRejectedGitHubTokenCookie(captured))) return

  const match = await findGitHubTokenCookieName(sent)
  if (match) await deleteRejectedGitHubTokenCookie(match)
}

/**
 * Reads the bearer token a request actually sent.
 *
 * Axios stores it as a string or behind `headers.get`. Anything else was
 * not this app's GitHub token, so a 401 for it must leave the cookie.
 *
 * @param headers - The failed request's headers, when Axios kept them.
 * @returns The token after `Bearer `, or null when the header is absent.
 */
function bearerFromHeaders(
  headers:
    { Authorization?: unknown; get?: (name: string) => unknown } | undefined,
): string | null {
  if (!headers) return null
  const field = headers.Authorization
  const raw =
    typeof field === 'string'
      ? field
      : typeof headers.get === 'function'
        ? headers.get('Authorization')
        : undefined
  if (typeof raw !== 'string' || !raw.startsWith('Bearer ')) return null
  const token = raw.slice('Bearer '.length)
  return token.length > 0 ? token : null
}

/**
 * Checks if the GitHub auth token is available.
 *
 * Used for early validation before making API calls.
 * In test mode, always returns true since mock token is used.
 *
 * @returns true if token is available, false otherwise
 *
 * @example
 * if (!(await hasGitHubToken())) {
 *   return { data: null, error: 'GitHub token not found' }
 * }
 */
export async function hasGitHubToken(): Promise<boolean> {
  return Boolean(await getGitHubToken())
}
