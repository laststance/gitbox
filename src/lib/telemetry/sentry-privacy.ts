/**
 * What the browser, the server and the proxy leave out of their reports to
 * Sentry. `src/instrumentation-client.ts`, `sentry.server.config.ts` and
 * `sentry.edge.config.ts` pass both exports to `Sentry.init`.
 */

import type { BrowserOptions } from '@sentry/nextjs'

import { removeNamesDeep } from '@/lib/telemetry/remove-names'

type Integration = Extract<
  NonNullable<BrowserOptions['integrations']>,
  unknown[]
>[number]

/**
 * What Sentry does not collect at all. Its defaults take everything.
 *
 * - `urlQueryParams`: `/cockpit?repo=…`, also where the query stands alone
 *   (`url.query`)
 * - `httpBodies`: a Server Action gets notes and repository names as its body
 * - `next-router-state-tree`: the router of Next.js sends the address of the
 *   page the user is on in this header, encoded
 */
export const SENTRY_DATA_COLLECTION: BrowserOptions['dataCollection'] = {
  urlQueryParams: false,
  httpBodies: [],
  httpHeaders: { request: { deny: ['next-router-state-tree'] } },
}

/**
 * Cuts the addresses in everything that is sent to Sentry.
 *
 * The SDK keeps the query in some places all the same (the breadcrumb of a
 * navigation, the addresses of a replay), and the path of a request to GitHub
 * names the repository.
 *
 * `beforeEnvelope` runs right before an envelope is sent, for errors, spans
 * and logs alike. A replay is sent without it, so it is cleaned one step
 * earlier. Sentry 11 never calls `beforeSendTransaction`: it sends
 * spans.
 *
 * @returns The integration for `Sentry.init`.
 * @example
 * Sentry.init({ integrations: [removeNamesIntegration()] })
 */
export const removeNamesIntegration = (): Integration => ({
  name: 'RemoveNames',
  setup: (client): void => {
    client.on('postprocessEvent', (event) => {
      if (event.type !== 'replay_event') return
      // The metadata is not sent, and leads to live objects of the SDK
      removeNamesDeep({ ...event, sdkProcessingMetadata: undefined })
    })
    client.on('beforeEnvelope', (envelope) => {
      removeNamesDeep(envelope)
    })
  },
})
