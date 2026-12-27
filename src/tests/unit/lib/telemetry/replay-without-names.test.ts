/**
 * Unit Tests: a Sentry Session Replay holds no name of a repository
 *
 * The recorder does not run in this environment, so the tests call what it
 * calls. `_recordingOptions` is private in the SDK: a failure right after an
 * update of `@sentry/nextjs` means that the field moved, and that replays
 * hold the address of the page again.
 *
 * @see src/lib/telemetry/replay-without-names.ts
 */

import { createRequire } from 'node:module'
import { join } from 'node:path'

import { describe, expect, test, vi } from 'vitest'

import { replayWithoutNames } from '@/lib/telemetry/replay-without-names'

// Vitest takes the server build of the SDK, which has no replay
vi.mock('@sentry/nextjs', () =>
  createRequire(import.meta.url)(
    join(
      process.cwd(),
      'node_modules/@sentry/nextjs/build/cjs/index.client.js',
    ),
  ),
)

/** The recorder's plugin, read from where the recorder reads it. */
function readRecorderPlugin(): { eventProcessor: (event: object) => object } {
  const replay = replayWithoutNames()
  return replay['_recordingOptions'].plugins[0]
}

describe('recording of a page', () => {
  test('holds the path of the page, not its query', () => {
    // Arrange
    const { eventProcessor } = readRecorderPlugin()

    // Act
    const recorded = eventProcessor({
      type: 4,
      data: { href: 'https://gitbox.example/inbox?q=secret', width: 1440 },
    })

    // Assert
    expect(recorded).toEqual({
      type: 4,
      data: { href: 'https://gitbox.example/inbox', width: 1440 },
    })
  })

  test('holds no address of a link, and style sheets as they are', () => {
    // Arrange: the shape rrweb gives a copy of the document
    const { eventProcessor } = readRecorderPlugin()
    const css = '.a{grid-area:1/1;color:#fff;background:url(/a.svg#b)}'

    // Act
    const recorded = eventProcessor({
      type: 2,
      data: {
        node: {
          childNodes: [
            { tagName: 'style', attributes: { _cssText: css } },
            {
              tagName: 'link',
              attributes: { rel: 'stylesheet', href: '/_next/static/a.css' },
            },
            {
              tagName: 'a',
              attributes: { href: 'https://secret.vercel.app' },
            },
            {
              tagName: 'a',
              attributes: { href: '/cockpit?repo=org%2Fsecret' },
            },
          ],
        },
      },
    })

    // Assert
    expect(recorded).toEqual({
      type: 2,
      data: {
        node: {
          childNodes: [
            { tagName: 'style', attributes: { _cssText: css } },
            {
              tagName: 'link',
              attributes: { rel: 'stylesheet', href: '/_next/static/a.css' },
            },
            { tagName: 'a', attributes: { href: '' } },
            { tagName: 'a', attributes: { href: '' } },
          ],
        },
      },
    })
  })

  test('holds navigations and requests without the query', () => {
    // Arrange
    const options = replayWithoutNames()['_initialOptions']

    // Act
    const recorded = options.beforeAddRecordingEvent({
      type: 5,
      data: {
        tag: 'performanceSpan',
        payload: { op: 'navigation.push', description: '/inbox?q=secret' },
      },
    })

    // Assert
    expect(recorded).toEqual({
      type: 5,
      data: {
        tag: 'performanceSpan',
        payload: { op: 'navigation.push', description: '/inbox' },
      },
    })
  })

  test('hides labels and the values of options', () => {
    // Arrange
    const { maskAttributeFn } = replayWithoutNames()['_recordingOptions']
    const option = document.createElement('div')

    // Act
    const label = maskAttributeFn('aria-label', 'Stage of org/secret', option)
    const value = maskAttributeFn('data-value', 'org/secret', option)

    // Assert
    expect(label).toBe('***** ** **********')
    expect(value).toBe('**********')
  })
})
