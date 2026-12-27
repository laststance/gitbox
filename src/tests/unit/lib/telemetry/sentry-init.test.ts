/**
 * Unit Tests: the browser, the server and the proxy start Sentry without names
 *
 * Each has an init file of its own. One that leaves the shared options out
 * sends the names of private repositories again, and nothing else notices.
 *
 * @see src/instrumentation-client.ts
 * @see sentry.server.config.ts
 * @see sentry.edge.config.ts
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({
  init: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
  replayIntegration: () => ({ name: 'Replay', _recordingOptions: {} }),
}))

describe('Sentry starts with the names left out', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.mocked(Sentry.init).mockClear()
  })

  test.each([
    ['browser', async () => import('@/instrumentation-client')],
    ['server', async () => import('../../../../../sentry.server.config')],
    ['proxy', async () => import('../../../../../sentry.edge.config')],
  ])('in the %s', async (_where, start) => {
    // Act
    await start()

    // Assert
    expect(Sentry.init).toHaveBeenCalledTimes(1)
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dataCollection: {
          urlQueryParams: false,
          httpBodies: [],
          httpHeaders: { request: { deny: ['next-router-state-tree'] } },
        },
        integrations: expect.arrayContaining([
          expect.objectContaining({ name: 'RemoveNames' }),
        ]),
      }),
    )
  })
})
