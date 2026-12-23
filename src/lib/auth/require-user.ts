import { redirect } from 'next/navigation'

import { ROUTES } from '@/lib/constants/routes'

import { getCachedClaims } from './get-cached-claims'

/**
 * Server Component auth guard. Redirects when no authenticated user.
 *
 * For a page that needs the full user of Supabase Auth and not only the
 * claims: `/account`. {@link getCachedClaims} answers first, so the two guards
 * agree on what a session is (an expired token and the token of an AI agent
 * are none). `getUser()` then asks the Auth server, not the cookie.
 *
 * @param redirectTo - Path to go to without a user. Defaults to `/login`.
 * @returns The Supabase client of the request and its user.
 * @example
 * const { supabase, user } = await requireUser()
 */
export async function requireUser(redirectTo: string = ROUTES.LOGIN) {
  const authedContext = await getCachedClaims()
  if (!authedContext) redirect(redirectTo)

  const { supabase } = authedContext
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(redirectTo)
  return { supabase, user }
}
