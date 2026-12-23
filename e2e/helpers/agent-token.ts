import { createHmac } from 'node:crypto'

/** The default JWT secret of every local Supabase stack, not a real secret. */
const LOCAL_JWT_SECRET =
  'super-secret-jwt-token-with-at-least-32-characters-long'

/** 2032-11-10, the expiry of the other fixture tokens. */
const FIXTURE_EXPIRY_SECONDS = 1983812996

/**
 * Mints a token as the database sees one of an AI agent: signed in as the
 * user, with the claim `client_id` that a browser session never carries.
 *
 * For PostgREST only, which checks the signature and nothing else. Supabase
 * Auth refuses it, because a token of an OAuth client has to belong to a
 * session.
 *
 * @param userId - The user the agent would work for.
 * @returns A JWT signed with the local secret.
 * @example
 * createAuthenticatedSupabaseClient(mintAgentToken(TEST_USER_ID))
 */
export function mintAgentToken(userId: string): string {
  const encode = (part: object): string =>
    Buffer.from(JSON.stringify(part)).toString('base64url')
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    iss: 'supabase-demo',
    role: 'authenticated',
    aud: 'authenticated',
    sub: userId,
    client_id: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987',
    exp: FIXTURE_EXPIRY_SECONDS,
  })}`
  const signature = createHmac('sha256', LOCAL_JWT_SECRET)
    .update(unsigned)
    .digest('base64url')
  return `${unsigned}.${signature}`
}
