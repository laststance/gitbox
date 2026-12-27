/**
 * Unit Tests: CSP reports go to Sentry without the names of repositories
 *
 * A browser writes the whole address of the page into a report. The route is
 * open to everybody, so it also has to refuse what no browser sends.
 *
 * @see src/app/api/csp-report/route.ts
 */

import axios from 'axios'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { POST } from '@/app/api/csp-report/route'

import nextConfig from '../../../../../../next.config'

vi.mock('axios')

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
  beforeEach(() => {
    vi.mocked(axios.post).mockReset().mockResolvedValue({ status: 200 })
  })

  test('sends the report on with the path of the page and without the repository', async () => {
    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.60'))

    // Assert
    expect(response.status).toBe(204)
    expect(axios.post).toHaveBeenCalledTimes(1)
    expect(axios.post).toHaveBeenCalledWith(
      'https://o1245861.ingest.us.sentry.io/api/4510597804261376/security/?sentry_key=06b1775946774ab1527986b339ea85ed',
      JSON.stringify({
        'csp-report': {
          'document-uri': 'https://gitbox.example/cockpit',
          referrer: 'https://gitbox.example/inbox',
          'violated-directive': 'worker-src',
          'blocked-uri': 'blob',
          'line-number': 10,
        },
      }),
      {
        headers: {
          'content-type': 'application/csp-report',
          'user-agent': 'gitbox-test',
          'x-forwarded-for': '203.0.113.60',
        },
        timeout: 5000,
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
    expect(axios.post).not.toHaveBeenCalled()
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
    expect(axios.post).toHaveBeenCalledTimes(120)
  })

  test('answers 502 when Sentry does not take the report', async () => {
    // Arrange
    vi.mocked(axios.post).mockRejectedValue(new Error('timeout'))

    // Act
    const response = await POST(reportRequest(REPORT, '203.0.113.63'))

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
