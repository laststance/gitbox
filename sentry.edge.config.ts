// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from '@sentry/nextjs'

import { SENTRY_DSN as dsn } from '@/lib/constants/sentry'
import {
  removeNamesIntegration,
  SENTRY_DATA_COLLECTION,
} from '@/lib/telemetry/sentry-privacy'

/**
 * Determines if Sentry should be enabled.
 * Only enables in production environment, NOT in:
 * - localhost development (NODE_ENV === 'development')
 * - E2E tests (APP_ENV === 'test')
 * - Vercel preview/development deployments
 *
 * @returns {boolean} Whether Sentry should be enabled
 */
function isSentryEnabled(): boolean {
  // Disable E2E/test builds before honoring deployment environment.
  // Must come before the VERCEL_ENV check so a production Vercel build
  // with APP_ENV=test (our E2E runner) never emits telemetry.
  if (process.env.APP_ENV === 'test') return false

  // Vercel provides VERCEL_ENV: 'production' | 'preview' | 'development'
  if (process.env.VERCEL_ENV) {
    return process.env.VERCEL_ENV === 'production'
  }
  return process.env.NODE_ENV === 'production'
}

Sentry.init({
  dsn,

  // Only enable Sentry in production environment
  enabled: isSentryEnabled(),

  // Names of repositories stay out of the reports
  dataCollection: SENTRY_DATA_COLLECTION,
  integrations: [removeNamesIntegration()],

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // Preserve message grouping and release health from Sentry 10.
  attachStacktrace: false,
})
