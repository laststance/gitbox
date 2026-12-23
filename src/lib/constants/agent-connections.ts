/**
 * The request of an agent cannot be answered any more: used, expired, opened
 * by another account first, or never made. Supabase Auth tells these apart in
 * no way the user could act on, and the way out is one.
 */
export const AGENT_REQUEST_GONE_MESSAGE =
  'This request is no longer valid. Start again from your agent.'

/** Supabase Auth gave no answer, so nothing is known to have changed. */
export const AUTH_SILENT_MESSAGE =
  'Could not reach the sign-in service. Try again.'
