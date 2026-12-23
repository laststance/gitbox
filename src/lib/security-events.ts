/**
 * Security Event Logging
 *
 * Centralized security event logging in Sentry: authentication,
 * authorization, account lifecycle and MCP tool calls, for the audit trail and
 * anomaly detection. Routine events are logs, the others are messages, which
 * Sentry groups into issues.
 *
 * @example
 * logSecurityEvent('login_success', { userId: 'user-123' })
 * logSecurityEvent('unauthorized_access', { path: '/board/456' })
 */

import * as Sentry from '@sentry/nextjs'

/**
 * Security event types for audit logging.
 *
 * - login_success: Successful OAuth authentication
 * - login_failure: Failed OAuth authentication (code exchange error)
 * - logout: User-initiated sign out
 * - account_deleted: User account permanently deleted
 * - unauthorized_access: Unauthenticated access to protected route
 * - rate_limited: Request blocked by rate limiter
 * - mcp_tool_call: A tool of the GitBox MCP endpoint ran (per-invocation audit)
 */
type SecurityEventType =
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'account_deleted'
  | 'unauthorized_access'
  | 'rate_limited'
  | 'mcp_tool_call'

/**
 * Context data for security events.
 * All fields are optional — include what's relevant for each event type.
 */
interface SecurityEventContext {
  /** User ID (when known) */
  userId?: string
  /** Request path */
  path?: string
  /** Error message (for failure events) */
  error?: string
  /** IP address or other request metadata */
  ip?: string
  /** The silent restart was already used, so this failure is final. */
  retried?: boolean
  /** MCP tool name, for `mcp_tool_call` events */
  tool?: string
  /** The agent that called the tool, for `mcp_tool_call` events */
  clientId?: string
  /** Whether the tool answered `ok`, for `mcp_tool_call` events */
  ok?: boolean
}

const WARNING_EVENTS = new Set<SecurityEventType>([
  'login_failure',
  'unauthorized_access',
  'rate_limited',
])

/**
 * Events that happen each time the app works as intended. As messages they
 * made an issue that grew with use and was flagged as escalating (GITBOX-1J).
 *
 * Only events of a route handler belong here: the SDK holds logs back and
 * flushes them after a route handler, and after a Server Action (`logout`,
 * `account_deleted`) it does not.
 */
const ROUTINE_EVENTS = new Set<SecurityEventType>([
  'login_success',
  'mcp_tool_call',
])

/**
 * Record a security event in Sentry, as a log when it is routine and as a
 * message, which raises an issue, otherwise.
 *
 * Both carry `category: 'security'` and `security_event: type`, to filter by
 * in Sentry under Logs and under Issues.
 *
 * @param type - The security event type
 * @param context - Additional context data for the event
 *
 * @example
 * // Successful login
 * logSecurityEvent('login_success', { userId: user.id })
 *
 * // Failed login attempt
 * logSecurityEvent('login_failure', { error: 'Invalid code' })
 *
 * // Unauthorized access blocked by proxy
 * logSecurityEvent('unauthorized_access', { path: '/board/123' })
 */
export function logSecurityEvent(
  type: SecurityEventType,
  context: SecurityEventContext = {},
): void {
  if (ROUTINE_EVENTS.has(type)) {
    Sentry.logger.info(`security: ${type}`, {
      category: 'security',
      security_event: type,
      ...context,
    })
    return
  }
  Sentry.captureMessage(`security: ${type}`, {
    level: WARNING_EVENTS.has(type) ? 'warning' : 'info',
    tags: {
      category: 'security',
      security_event: type,
    },
    extra: context as Record<string, unknown>,
  })
}
