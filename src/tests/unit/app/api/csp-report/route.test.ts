/**
 * Unit Tests: CSP reports go to Sentry without the names of repositories
 *
 * A browser writes the whole address of the page into a report. The route is
 * open to everybody, so it also has to refuse what no browser sends.
 *
 * @see src/app/api/csp-report/route.ts
 */

import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { POST } from '@/app/api/csp-report/route'

import nextConfig from '../../../../../../next.config'

/** A report as Chromium sends it for a page with a repository open. */
const REPORT = JSON.stringify({
  'csp-report': {
    'document-uri': 'https://gitbox.example/cockpit?repo=org%2Fsecret',
    referrer: 'https://gitbox.example/inbox?q=secret',
    'violated-directive': 'worker-src',
    'blocked-uri': 'blob',
    'line-number': 10,
  },
})

/** A request from one client address, so the tests do not share a count. */
function reportRequest(body: string, clientIp: string): NextRequest {
  return new NextRequest('https://gitbox.example/api/csp-report', {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/csp-report',
      'user-agent': 'gitbox-test',
      'x-forwarded-for': clientIp,
      referer: 'https://gitbox.example/cockpit?repo=org%2Fsecret',
    },
  })
}

describe('POST /api/csp-report', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockImplementation(async () =>
      Promise.resolve(new Response(null, { status: 200 })),
    )
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('sends the report on with the path of the page and without the repository', async () => {
    // Arrange
    const timeLimit = vi.spyOn(AbortSignal, 'timeout')

    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.60'))

    // Assert
    expect(response.status).toBe(204)
    expect(timeLimit).toHaveBeenCalledExactlyOnceWith(5_000)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://o1245861.ingest.us.sentry.io/api/4510597804261376/security/?sentry_key=06b1775946774ab1527986b339ea85ed',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/csp-report',
          'user-agent': 'gitbox-test',
          'x-forwarded-for': '203.0.113.60',
        },
        body: JSON.stringify({
          'csp-report': {
            'document-uri': 'https://gitbox.example/cockpit',
            referrer: 'https://gitbox.example/inbox',
            'violated-directive': 'worker-src',
            'blocked-uri': 'blob',
            'line-number': 10,
          },
        }),
        cache: 'no-store',
        signal: timeLimit.mock.results[0]?.value,
      },
    )
  })

  test.each([
    ['no JSON', 'hello', 400],
    ['JSON of another shape', '{"csp-report":{"a":{"b":1}}}', 400],
    ['a body no report reaches', `"${'a'.repeat(20_000)}"`, 413],
  ])('sends nothing for %s', async (_what, body, status) => {
    // Act
    const response = await POST(reportRequest(body, '203.0.113.61'))

    // Assert
    expect(response.status).toBe(status)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('refuses the 121st report of a minute from one address', async () => {
    // Arrange
    for (let sent = 0; sent < 120; sent += 1) {
      await POST(reportRequest(REPORT, '203.0.113.62'))
    }

    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.62'))

    // Assert
    expect(response.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(120)
  })

  test('answers 502 when Sentry does not take the report', async () => {
    // Arrange
    fetchMock.mockRejectedValue(new Error('timeout'))

    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.63'))

    // Assert
    expect(response.status).toBe(502)
  })

  // Value: protects=a lost report is not told as a stored one; fails_when=the browser gets 204, because `fetch` does not throw for a refusal; why_new=the library threw by itself; seam=fetch replaced; no_claim=that Sentry has the reports it accepts
  test.each([
    ['refuses the report', 403],
    ['has too many', 429],
    ['is down', 503],
  ])('answers 502 when Sentry %s', async (_what, status) => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(null, { status }))

    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.64'))

    // Assert
    expect(response.status).toBe(502)
  })
})

describe('headers of every page', () => {
  test('browsers post CSP reports to this app, and tell nobody the query of a page', async () => {
    // Act
    const rules = (await nextConfig.headers?.()) ?? []
    const headers = Object.fromEntries(
      rules.flatMap((rule) =>
        rule.headers.map(({ key, value }) => [key, value]),
      ),
    )

    // Assert
    expect(headers['Content-Security-Policy-Report-Only']).toMatch(
      /; report-uri \/api\/csp-report$/,
    )
    expect(headers['Referrer-Policy']).toBe('strict-origin')
  })
})
