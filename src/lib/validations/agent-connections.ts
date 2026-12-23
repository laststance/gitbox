import { z } from 'zod'

/**
 * The id of an agent's request, as Supabase Auth puts it into the address of
 * the consent page: 32 letters and digits today.
 *
 * The client library writes it into a path at Supabase Auth without encoding
 * it. With `../` in it, a link to the consent page could make the browser
 * session of the reader call another endpoint there, so only a plain word
 * passes.
 */
export const authorizationIdSchema = z.string().regex(/^[\w-]{1,128}$/)

/** The id Supabase Auth gave a registered agent. */
export const agentClientIdSchema = z.uuid()
