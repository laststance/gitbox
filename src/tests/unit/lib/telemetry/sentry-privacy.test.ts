/**
 * Unit Tests: what a Sentry client sends holds no name of a repository
 *
 * Runs the real SDK with a transport that keeps the envelopes, so an update
 * of the SDK that stops calling the integration, or that collects a query in
 * a new place, fails here.
 *
 * @see src/lib/telemetry/sentry-privacy.ts
 */

import * as Sentry from '@sentry/nextjs'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import {
  removeNamesIntegration,
  SENTRY_DATA_COLLECTION,
} from '@/lib/telemetry/sentry-privacy'

const sentEnvelopes: string[] = []

/** The bodies Sentry got, of every kind. */
async function readSentText(): Promise<string> {
  await Sentry.flush(2000)
  return sentEnvelopes.join('\n')
}

describe('reports to Sentry', () => {
  beforeAll(() => {
    Sentry.init({
      dsn: 'https://key@sentry.invalid/1',
      tracesSampleRate: 1,
      dataCollection: SENTRY_DATA_COLLECTION,
      integrations: [removeNamesIntegration()],
      transport: () => ({
        send: async (envelope: unknown) => {
          sentEnvelopes.push(JSON.stringify(envelope))
          return {}
        },
        flush: async () => true,
      }),
    })
  })

  afterAll(async () => {
    await Sentry.close()
  })

  test('an error is sent with the path of the page and without the repository', async () => {
    // Arrange
    sentEnvelopes.length = 0

    // Act
    Sentry.withScope((scope) => {
      scope.addBreadcrumb({
        category: 'navigation',
        data: { from: '/inbox?q=secret', to: '/cockpit?repo=org%2Fsecret' },
      })
      Sentry.captureException(new Error('No answer from /focus?q=secret'))
    })
    const sent = await readSentText()

    // Assert
    expect(sent).toContain('No answer from /focus')
    expect(sent).toContain('"to":"/cockpit"')
    expect(sent).not.toContain('secret')
  })

  test('a span is sent with the kind of request to GitHub and without the repository', async () => {
    // Arrange
    sentEnvelopes.length = 0

    // Act
    Sentry.startSpan(
      {
        name: 'GET https://api.github.com/repos/org/secret',
        attributes: { 'url.full': 'https://gitbox.example/inbox?q=secret' },
      },
      () => undefined,
    )
    const sent = await readSentText()

    // Assert
    expect(sent).toContain('GET https://api.github.com/repos/[owner]/[repo]')
    expect(sent).toContain('https://gitbox.example/inbox')
    expect(sent).not.toContain('secret')
  })

  test('a log is sent without the repository', async () => {
    // Arrange
    sentEnvelopes.length = 0

    // Act
    Sentry.logger.info('security: login_success', {
      path: '/login?next=%2Fcockpit%3Frepo%3Dorg%252Fsecret',
    })
    const sent = await readSentText()

    // Assert
    expect(sent).toContain('security: login_success')
    expect(sent).not.toContain('secret')
  })

  test('an object that was logged to the console stays as it is', async () => {
    // Arrange: Sentry keeps the object itself until it sends the next error.
    // The app still uses it, and it can point back at itself
    sentEnvelopes.length = 0
    const filters: Record<string, unknown> = { page: '/inbox?q=secret' }
    filters.self = filters

    // Act
    Sentry.withScope((scope) => {
      scope.addBreadcrumb({
        category: 'console',
        data: { arguments: [filters] },
      })
      Sentry.captureException(new Error('After a log'))
    })
    const sent = await readSentText()

    // Assert
    expect(sent).toContain('After a log')
    expect(sent).not.toContain('secret')
    expect(filters.page).toBe('/inbox?q=secret')
  })

  test('a replay is cleaned too, although it is sent without the envelope hook', () => {
    // Arrange: Sentry Replay prepares its event, tells the client, and calls
    // the transport itself
    const replayEvent = {
      type: 'replay_event' as const,
      urls: ['https://gitbox.example/inbox#secret?q=secret'],
      request: { url: 'https://gitbox.example/inbox?q=secret' },
    }

    // Act
    Sentry.getClient()?.emit('postprocessEvent', replayEvent)

    // Assert
    expect(replayEvent).toEqual({
      type: 'replay_event',
      urls: ['https://gitbox.example/inbox'],
      request: { url: 'https://gitbox.example/inbox' },
    })
  })
})
