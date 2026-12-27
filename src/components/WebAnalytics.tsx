'use client'

import { Analytics, type BeforeSend } from '@vercel/analytics/next'
import { memo } from 'react'

import { removeNames } from '@/lib/telemetry/remove-names'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

/** A page view counts the path; the query can name a private repository. */
const withoutNames: BeforeSend = (event) => ({
  ...event,
  url: removeNames(event.url),
})

/**
 * Vercel Web Analytics for every page. A Client Component of its own because
 * a Server Component cannot pass a function. Rendered by the root layout.
 *
 * @returns The script of Vercel Web Analytics.
 * @example
 * <WebAnalytics />
 */
export const WebAnalytics = memo(function WebAnalytics() {
  return <Analytics beforeSend={withoutNames} />
}, areServerRenderedPropsEqual)
