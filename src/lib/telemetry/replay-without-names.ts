import * as Sentry from '@sentry/nextjs'

import { removeNamesDeep } from '@/lib/telemetry/remove-names'

/** Type of the rrweb event that holds the address of the page. */
const RRWEB_META_EVENT = 4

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
    {
      name: 'remove-names',
      eventProcessor: (event: { type: number }) =>
        event.type === RRWEB_META_EVENT
          ? removeNamesDeep(event)
          : hideLinks(event),
    },
  ]
  return replay
}

/**
 * Empties every `href` inside an rrweb event, in place. A link can go to any
 * site (`https://<project>.vercel.app`), so no part of it is safe to keep. The
 * other strings stay, because style sheets are among them.
 *
 * Called for each event that copies the document or a change of it.
 *
 * @param event - An event of rrweb, or a part of one.
 * @returns The same object.
 * @example
 * hideLinks({ tagName: 'a', attributes: { href: 'https://example.com' } })
 * // => { tagName: 'a', attributes: { href: '' } }
 */
function hideLinks<T extends object>(event: T): T {
  const fields = event as Record<string, unknown>
  // The address of a style sheet: without it the replay has no layout
  if (fields.tagName === 'link') return event
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'href') {
      fields[key] = ''
    } else if (typeof value === 'object' && value !== null) {
      hideLinks(value)
    }
  }
  return event
}
