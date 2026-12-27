/**
 * Internal route paths.
 * Centralized to keep auth redirects and error-fallback targets consistent.
 */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  BOARDS: '/boards',
  BOARDS_NEW: '/boards/new',
  FAVORITES: '/boards/favorites',
  INBOX: '/inbox',
  FOCUS: '/focus',
  COCKPIT: '/cockpit',
  ACCOUNT: '/account',
  SETTINGS: '/settings',
  TERMS: '/terms',
  PRIVACY: '/privacy',
  DOCS_MCP: '/docs/mcp',
  OAUTH_CONSENT: '/oauth/consent',
} as const

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES]

/**
 * Where the MCP server at `/api/mcp` says who issues its tokens (RFC 9728:
 * the well-known prefix, then the path of the server). Its 401 names this
 * path, the proxy lets it through without a session, and the folder
 * `src/app/.well-known/` answers it.
 */
export const MCP_RESOURCE_METADATA_PATH =
  '/.well-known/oauth-protected-resource/api/mcp'

/**
 * Path the browser posts Sentry events to (`tunnelRoute` in next.config.ts).
 * The proxy forwards what arrives there to this app's Sentry project, so both
 * must name the same path.
 */
export const SENTRY_TUNNEL_ROUTE = '/monitoring'

/**
 * Path browsers post violations of the Content-Security-Policy to
 * (`report-uri` in next.config.ts). `src/app/api/csp-report/route.ts` answers
 * it.
 */
export const CSP_REPORT_ROUTE = '/api/csp-report'
