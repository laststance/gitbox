/**
 * Unit Tests: the proxy still stands in front of the Sentry tunnel path
 *
 * The browser posts error reports to `/monitoring`. `src/proxy.ts` answers
 * every request on that path. `@sentry/nextjs` 11.27 no longer registers the
 * old `tunnelRoute` rewrite that forwarded cookies and took the Sentry
 * project from the query string. These tests compile the matcher the build
 * compiles, and they fail if that ingest rewrite comes back. They do not
 * boot Next and they do not send a report.
 *
 * @see src/proxy.ts
 * @see next.config.ts
 */

import { describe, expect, test } from 'vitest'

import { config } from '@/proxy'

import nextConfig from '../../../next.config'

type CompiledMatcher = { regexp: string }

type Rewrite = { source?: string; destination?: string }

type RewriteGroups = {
  beforeFiles?: Rewrite[]
  afterFiles?: Rewrite[]
  fallback?: Rewrite[]
}

// Next's build helper has no public types. It is the compiler that turns
// `config.matcher` into the regexp the proxy runs under.
const { getMiddlewareMatchers } =
  (await import('next/dist/build/analysis/get-page-static-info.js')) as unknown as {
    getMiddlewareMatchers: (
      matchers: readonly string[],
      nextConfig: { basePath?: string },
    ) => CompiledMatcher[]
  }

const tunnelPaths = ['/monitoring', '/Monitoring', '/monitoring/'] as const

const listRewrites = (result: unknown): Rewrite[] => {
  if (Array.isArray(result)) return result as Rewrite[]
  if (result && typeof result === 'object') {
    const groups = result as RewriteGroups
    return [
      ...(groups.beforeFiles ?? []),
      ...(groups.afterFiles ?? []),
      ...(groups.fallback ?? []),
    ]
  }
  return []
}

describe('proxy matcher', () => {
  // Value: protects=the proxy still runs for the paths the Sentry tunnel uses
  //   fails_when=the matcher excludes /monitoring, its trailing slash, or a capital M
  //   no_claim=the tunnel is unreachable in production. The test compiles the matcher; it does not boot Next.
  test('runs for /monitoring, /Monitoring, and /monitoring/', () => {
    // Arrange
    const matchers = config.matcher
    expect(typeof matchers[0]).toBe('string')
    const compiled = getMiddlewareMatchers(matchers, {})
    const regexp = new RegExp(compiled[0]?.regexp ?? '')

    // Act
    const matches = tunnelPaths.map((path) => regexp.test(path))

    // Assert
    expect(matches).toEqual([true, true, true])
  })
})

describe('Sentry tunnel rewrite', () => {
  // Value: protects=Next does not register a rewrite that forwards /monitoring to Sentry
  //   fails_when=an ingest rewrite whose destination is sentry.io appears again
  //   no_claim=a request with cookies reached Sentry. The test reads the exported Next config.
  test('does not register an ingest rewrite to sentry.io', async () => {
    // Arrange
    const rewrites = nextConfig.rewrites

    // Act
    const result =
      typeof rewrites === 'function' ? await rewrites() : (rewrites ?? [])
    const ingestRewrites = listRewrites(result).filter((rewrite) =>
      rewrite.destination?.includes('sentry.io'),
    )

    // Assert
    expect(ingestRewrites).toEqual([])
  })
})
