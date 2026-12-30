/**
 * Where browsers post violations of the Content-Security-Policy.
 *
 * A browser writes the address of the page into its report, with the query,
 * and the name of a private repository can stand there. Nothing can change
 * that in the browser, so the report comes here first and goes on to Sentry
 * without the names.
 */

import { destr } from 'destr'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { SENTRY_CSP_REPORT_URI } from '@/lib/constants/sentry'
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit/config'
import { getClientIp } from '@/lib/rate-limit/edge-memory'
import {
  allowSharedEdgeRequest,
  SENTRY_TUNNEL_RATE_LIMIT_ID,
} from '@/lib/rate-limit/shared-edge-limit'
import { removeNamesDeep } from '@/lib/telemetry/remove-names'

/** A report is about 1.5 KB, most of it the policy. */
const MAX_REPORT_CHARACTERS = 20_000

/** How long Sentry may take to accept a report. */
const FORWARD_TIMEOUT_MS = 5_000

/** The body of a `report-uri` report: one flat object under `csp-report`. */
const cspReportSchema = z.object({
  'csp-report': z.record(
    z.string(),
    z.union([z.string(), z.number(), z.null()]),
  ),
})

/**
 * Sends a CSP report on to this app's Sentry project, without the names of
 * repositories.
 *
 * Browsers call it, for signed-out pages too, so it asks for no session. The
 * destination is a constant, and the count is the one of the Sentry tunnel.
 *
 * @param request - The report of a browser (`report-uri` in next.config.ts).
 * @returns
 * - `204` when Sentry has the report
 * - `400` when the body is no CSP report, `413` when it is too long for one
 * - `429` when the client address sent too many reports
 * - `502` when Sentry did not take it
 * @example
 * // POST { "csp-report": { "document-uri": "https://…/inbox?q=secret" } }
 * // sends { "csp-report": { "document-uri": "https://…/inbox" } }
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { maxRequests, windowMs } = RATE_LIMIT_CONFIG.sentryTunnel
  const reportIsAllowed = await allowSharedEdgeRequest(
    request,
    `sentry-tunnel:${getClientIp(request)}`,
    maxRequests,
    windowMs,
    SENTRY_TUNNEL_RATE_LIMIT_ID,
  )
  if (!reportIsAllowed) return new NextResponse(null, { status: 429 })

  const body = await request.text()
  if (body.length > MAX_REPORT_CHARACTERS) {
    return new NextResponse(null, { status: 413 })
  }
  // Anybody can post here, so only the shape a browser sends goes on
  const report = cspReportSchema.safeParse(destr(body))
  if (!report.success) return new NextResponse(null, { status: 400 })

  const headers: Record<string, string> = {
    'content-type': 'application/csp-report',
  }
  // Sentry reads the browser and the address of the client from these two
  for (const name of ['user-agent', 'x-forwarded-for']) {
    const value = request.headers.get(name)
    if (value !== null) headers[name] = value
  }
  try {
    const response = await fetch(SENTRY_CSP_REPORT_URI, {
      method: 'POST',
      headers,
      body: JSON.stringify(removeNamesDeep(report.data)),
      cache: 'no-store',
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    })
    if (response.ok) return new NextResponse(null, { status: 204 })
  } catch {
    // No answer from Sentry ends like a refusal
  }
  // The report is lost, as it was when the browser posted it to Sentry
  return new NextResponse(null, { status: 502 })
}
