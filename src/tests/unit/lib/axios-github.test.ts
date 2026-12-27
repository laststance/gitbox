/**
 * Unit Tests: axios-github
 *
 * Tests for GitHub API Axios instance and token utilities:
 * - createGitHubAxios (axios instance creation)
 * - getGitHubToken (request-cookie and E2E token resolution)
 * - hasGitHubToken (token availability check)
 * - 401 response interceptor (clears stale cookie via deleteGitHubTokenCookie)
 */

import axios from 'axios'
import { cookies } from 'next/headers'
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import {
  deleteGitHubTokenCookie,
  deleteRejectedGitHubTokenCookie,
  getGitHubTokenCookieName,
} from '@/lib/constants/cookies'
import type * as CookiesModule from '@/lib/constants/cookies'

// Mock next/headers before importing the module
vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}))

// Mock the cookie helper so we can spy on the delete call without touching
// the real Next cookie store (which is not available in this test runtime).
vi.mock('@/lib/constants/cookies', async () => {
  const actual = await vi.importActual<typeof CookiesModule>(
    '@/lib/constants/cookies',
  )
  return {
    ...actual,
    deleteGitHubTokenCookie: vi.fn().mockResolvedValue(undefined),
    deleteRejectedGitHubTokenCookie: vi.fn().mockResolvedValue(true),
  }
})

describe('axios-github', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.resetModules()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.clearAllMocks()
  })

  describe('createGitHubAxios', () => {
    test('should create an axios instance with correct base URL', async () => {
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      expect(instance.defaults.baseURL).toBe('https://api.github.com')
    })

    test('should set correct default headers', async () => {
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      expect(instance.defaults.headers['Accept']).toBe(
        'application/vnd.github+json',
      )
      expect(instance.defaults.headers['User-Agent']).toBe('GitBox-App')
      expect(instance.defaults.headers['X-GitHub-Api-Version']).toBe(
        '2026-03-10',
      )
    })

    test('should set 10 second timeout', async () => {
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      expect(instance.defaults.timeout).toBe(10000)
    })

    test('should add request interceptor', async () => {
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      // Axios interceptors have handlers array
      expect(instance.interceptors.request).toBeDefined()
    })

    test('uses an explicit cached-loader token without reading request cookies', async () => {
      // Arrange
      process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'false'
      process.env.APP_ENV = 'production'
      const cookieStore = {
        get: vi.fn().mockReturnValue({ value: 'request-cookie-token' }),
      }
      vi.mocked(cookies).mockResolvedValue(cookieStore as never)
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios({
        token: 'cached-loader-token',
        clearTokenCookieOnUnauthorized: false,
      })
      const requestConfig = {
        headers: { Authorization: 'Bearer cached-loader-token' },
      }
      const requestInterceptor = (
        instance.interceptors.request as never as {
          handlers: Array<{
            fulfilled: (
              config: typeof requestConfig,
            ) => Promise<typeof requestConfig>
          }>
        }
      ).handlers[0]?.fulfilled

      // Act
      const result = await requestInterceptor?.(requestConfig)

      // Assert
      expect(instance.defaults.headers.Authorization).toBe(
        'Bearer cached-loader-token',
      )
      expect(result?.headers.Authorization).toBe('Bearer cached-loader-token')
      expect(cookies).not.toHaveBeenCalled()
      expect(cookieStore.get).not.toHaveBeenCalled()
    })

    describe('request interceptor in test mode', () => {
      beforeEach(() => {
        process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
        process.env.APP_ENV = 'test'
      })

      test('should add mock token header in test mode', async () => {
        vi.resetModules()
        const { createGitHubAxios } = await import('@/lib/axios-github')
        const instance = createGitHubAxios()

        // Create a mock config
        const config = {
          headers: {} as Record<string, string>,
        } as any

        // Get the interceptor function
        const interceptorFn = (instance.interceptors.request as any).handlers[0]
          .fulfilled

        const result = await interceptorFn(config)

        expect(result.headers.Authorization).toBe(
          'Bearer mock-github-provider-token-for-testing',
        )
      })
    })

    describe('request interceptor in production mode', () => {
      beforeEach(() => {
        process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'false'
        process.env.APP_ENV = 'production'
      })

      test('should read token from cookies', async () => {
        const mockCookieStore = {
          get: vi.fn().mockReturnValue({ value: 'real-github-token' }),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { createGitHubAxios } = await import('@/lib/axios-github')
        const instance = createGitHubAxios()

        const config = {
          headers: {} as Record<string, string>,
        } as any

        const interceptorFn = (instance.interceptors.request as any).handlers[0]
          .fulfilled

        const result = await interceptorFn(config)

        expect(result.headers.Authorization).toBe('Bearer real-github-token')
        expect(result.gitHubTokenCookieName).toBe(getGitHubTokenCookieName())
      })

      test('should not add Authorization header when no token', async () => {
        const mockCookieStore = {
          get: vi.fn().mockReturnValue(undefined),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { createGitHubAxios } = await import('@/lib/axios-github')
        const instance = createGitHubAxios()

        const config = {
          headers: {} as Record<string, string>,
        } as any

        const interceptorFn = (instance.interceptors.request as any).handlers[0]
          .fulfilled

        const result = await interceptorFn(config)

        expect(result.headers.Authorization).toBeUndefined()
      })
    })
  })

  describe('getGitHubToken', () => {
    test('returns the MSW token only when the explicit E2E flags are enabled', async () => {
      // Arrange
      process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
      process.env.APP_ENV = 'test'
      const cookieStore = {
        get: vi.fn().mockReturnValue({ value: 'real-github-token' }),
      }
      vi.mocked(cookies).mockResolvedValue(cookieStore as never)
      vi.resetModules()
      const { getGitHubToken } = await import('@/lib/axios-github')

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
      const { getGitHubToken } = await import('@/lib/axios-github')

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
      const { getGitHubToken } = await import('@/lib/axios-github')

      // Act
      const token = await getGitHubToken()

      // Assert
      expect(token).toBe('real-github-token')
      expect(cookieStore.get).toHaveBeenCalledTimes(1)
    })
  })

  describe('hasGitHubToken', () => {
    describe('in test mode', () => {
      beforeEach(() => {
        process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'true'
        process.env.APP_ENV = 'test'
      })

      test('should return true in test mode', async () => {
        vi.resetModules()
        const { hasGitHubToken } = await import('@/lib/axios-github')

        const result = await hasGitHubToken()

        expect(result).toBe(true)
      })

      test('should NOT treat NODE_ENV=test alone as test mode (requires APP_ENV=test)', async () => {
        // Vitest/Jest default NODE_ENV to 'test' — trusting it as a signal
        // would accidentally enable the mock-token path in unit tests that
        // run against production code. Gate must require APP_ENV=test too.
        //
        // `delete` is required: assigning `undefined` coerces to the string
        // 'undefined' and leaves the key present on process.env.
        delete process.env.APP_ENV
        ;(process.env as Record<string, string | undefined>).NODE_ENV = 'test'

        const mockCookieStore = {
          get: vi.fn().mockReturnValue(undefined),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { hasGitHubToken } = await import('@/lib/axios-github')

        const result = await hasGitHubToken()

        expect(result).toBe(false)
        expect(mockCookieStore.get).toHaveBeenCalled()
      })
    })

    describe('in production mode', () => {
      beforeEach(() => {
        process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'false'
        process.env.APP_ENV = 'production'
        ;(process.env as Record<string, string | undefined>).NODE_ENV =
          'production'
      })

      test('should return true when token exists', async () => {
        const mockCookieStore = {
          get: vi.fn().mockReturnValue({ value: 'github-token' }),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { hasGitHubToken } = await import('@/lib/axios-github')

        const result = await hasGitHubToken()

        expect(result).toBe(true)
      })

      test('should return false when token does not exist', async () => {
        const mockCookieStore = {
          get: vi.fn().mockReturnValue(undefined),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { hasGitHubToken } = await import('@/lib/axios-github')

        const result = await hasGitHubToken()

        expect(result).toBe(false)
      })

      test('should return false when token value is empty', async () => {
        const mockCookieStore = {
          get: vi.fn().mockReturnValue({ value: '' }),
        }
        vi.mocked(cookies).mockResolvedValue(mockCookieStore as any)

        vi.resetModules()
        const { hasGitHubToken } = await import('@/lib/axios-github')

        const result = await hasGitHubToken()

        expect(result).toBe(false)
      })
    })
  })

  describe('response interceptor: 401 cookie cleanup', () => {
    beforeEach(() => {
      process.env.NEXT_PUBLIC_ENABLE_MSW_MOCK = 'false'
      process.env.APP_ENV = 'production'
      vi.mocked(deleteGitHubTokenCookie).mockClear()
      vi.mocked(deleteRejectedGitHubTokenCookie).mockClear()
      process.env.NEXT_PUBLIC_SUPABASE_URL =
        'https://zfcwvzazzzsefbkztsyp.supabase.co'
      vi.mocked(cookies).mockResolvedValue({
        get: vi.fn().mockReturnValue({ value: 'github-token' }),
      } as never)
    })

    /**
     * Helper: Build a structurally-valid AxiosError so the interceptor's
     * `axios.isAxiosError(error)` guard passes.
     *
     * Constructing via `new axios.AxiosError(...)` guarantees the prototype
     * chain matches what `isAxiosError` checks for — a plain `{ isAxiosError:
     * true, ... }` object would fail that check.
     */
    function makeAxiosError(status: number, bearer = 'github-token') {
      return new axios.AxiosError(
        'Request failed',
        'ERR_BAD_REQUEST',
        { headers: { Authorization: `Bearer ${bearer}` } } as never,
        undefined,
        {
          status,
          data: {},
          statusText: 'Error',
          headers: {},
          config: {
            headers: { Authorization: `Bearer ${bearer}` } as never,
          },
        } as never,
      )
    }

    test('deletes the generation the rejected request sent', async () => {
      // Arrange: the request recorded the name it sent. A refresh stores the
      // next generation under another name, which this deletion does not use.
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()
      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected
      const unauthorized = makeAxiosError(401, 'stale-token')
      ;(
        unauthorized.config as { gitHubTokenCookieName?: string }
      ).gitHubTokenCookieName = 'gh_token_zfcwvzaz'

      // Act
      await expect(rejectedHandler(unauthorized)).rejects.toBeDefined()

      // Assert
      expect(deleteRejectedGitHubTokenCookie).toHaveBeenCalledTimes(1)
      expect(deleteRejectedGitHubTokenCookie).toHaveBeenCalledWith(
        'gh_token_zfcwvzaz',
      )
      expect(deleteGitHubTokenCookie).not.toHaveBeenCalled()
    })

    test('clears the GitHub cookie when the API responds 401', async () => {
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected

      await expect(rejectedHandler(makeAxiosError(401))).rejects.toBeDefined()

      expect(deleteRejectedGitHubTokenCookie).toHaveBeenCalledTimes(1)
      expect(deleteRejectedGitHubTokenCookie).toHaveBeenCalledWith(
        'gh_token_zfcwvzaz',
      )
      expect(deleteGitHubTokenCookie).not.toHaveBeenCalled()
    })

    test('does NOT clear the cookie on non-401 errors (403, 404, 500)', async () => {
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected

      for (const status of [403, 404, 500]) {
        await expect(
          rejectedHandler(makeAxiosError(status)),
        ).rejects.toBeDefined()
      }

      expect(deleteRejectedGitHubTokenCookie).not.toHaveBeenCalled()
      expect(deleteGitHubTokenCookie).not.toHaveBeenCalled()
    })

    test('does NOT clear the cookie on non-axios errors (network drop, timeout)', async () => {
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected

      const plainError = new Error('Network down')
      await expect(rejectedHandler(plainError)).rejects.toBe(plainError)

      expect(deleteRejectedGitHubTokenCookie).not.toHaveBeenCalled()
      expect(deleteGitHubTokenCookie).not.toHaveBeenCalled()
    })

    test('still rejects the original error when cookie deletion throws', async () => {
      vi.mocked(deleteRejectedGitHubTokenCookie).mockRejectedValueOnce(
        new Error('cookie store unavailable in static generation'),
      )
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios()

      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected

      const original = makeAxiosError(401)
      await expect(rejectedHandler(original)).rejects.toBe(original)
    })

    test('preserves request cookies when a cached loader handles a 401 outside the interceptor', async () => {
      // Arrange
      vi.resetModules()
      const { createGitHubAxios } = await import('@/lib/axios-github')
      const instance = createGitHubAxios({
        token: 'cached-loader-token',
        clearTokenCookieOnUnauthorized: false,
      })
      const rejectedHandler = (instance.interceptors.response as any)
        .handlers[0].rejected
      const unauthorizedError = makeAxiosError(401)

      // Act
      const rejection = expect(rejectedHandler(unauthorizedError)).rejects

      // Assert
      await rejection.toBe(unauthorizedError)
      expect(deleteRejectedGitHubTokenCookie).not.toHaveBeenCalled()
      expect(deleteGitHubTokenCookie).not.toHaveBeenCalled()
    })
  })
})
