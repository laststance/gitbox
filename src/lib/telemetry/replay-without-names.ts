import * as Sentry from '@sentry/nextjs'

import { removeNames, removeNamesDeep } from '@/lib/telemetry/remove-names'

/**
 * Sentry Session Replay without the names of repositories.
 *
 * By default a replay hides the text of a page and three attributes, and
 * keeps the address of the page and of every link.
 *
 * Called once by `src/instrumentation-client.ts`.
 *
 * @returns The integration for `Sentry.init`.
 * @example
 * Sentry.init({ integrations: [replayWithoutNames()] })
 */
export function replayWithoutNames(): ReturnType<
  typeof Sentry.replayIntegration
> {
  const replay = Sentry.replayIntegration({
    // The three defaults, which this list replaces, and the attribute cmdk
    // writes the text of an option to
    maskAttributes: ['title', 'placeholder', 'aria-label', 'data-value'],
    // Navigations, requests and breadcrumbs inside the recording
    beforeAddRecordingEvent: (event) => removeNamesDeep(event),
  })
  // The page and its links are in events of rrweb, the recorder Sentry uses.
  // They never reach beforeAddRecordingEvent, and `href` cannot be masked, but
  // rrweb takes plugins. Sentry has no option for them.
  replay['_recordingOptions'].plugins = [
    { name: 'remove-names', eventProcessor: removeNamesFromLinks },
  ]
  return replay
}

/**
 * Cuts every `href` inside an rrweb event, in place: the address of the page
 * and the links of its copy of the document. The other strings stay, because
 * style sheets are among them and a `#` begins a color there.
 *
 * Called by rrweb for each event it records.
 *
 * @param event - An event of rrweb, or a part of one.
 * @returns The same object.
 * @example
 * removeNamesFromLinks({ type: 4, data: { href: '/inbox?q=secret' } })
 * // => { type: 4, data: { href: '/inbox' } }
 */
function removeNamesFromLinks<T extends object>(event: T): T {
  const fields = event as Record<string, unknown>
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'href' && typeof value === 'string') {
      fields[key] = removeNames(value)
    } else if (typeof value === 'object' && value !== null) {
      removeNamesFromLinks(value)
    }
  }
  return event
}
