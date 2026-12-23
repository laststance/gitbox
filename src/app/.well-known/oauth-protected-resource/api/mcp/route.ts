/**
 * Where an agent signs in for `/api/mcp` (RFC 9728).
 *
 * The 401 of the MCP server names this address. It answers which server
 * issues the tokens: the OAuth server of Supabase Auth. Read without a
 * session, so the path stands in `publicPaths` of `src/proxy.ts`. The folder
 * spells {@link MCP_RESOURCE_METADATA_PATH}.
 */

import {
  metadataCorsOptionsRequestHandler,
  protectedResourceHandler,
} from 'mcp-handler'

import { env } from '@/lib/env'

/**
 * `GET /.well-known/oauth-protected-resource/api/mcp`
 *
 * @param request - Any request; its public address becomes `resource`.
 * @returns The metadata as JSON, for every origin.
 * @example
 * // => { "resource": "https://gitbox-laststance.vercel.app/api/mcp",
 * //      "authorization_servers": ["https://<project>.supabase.co/auth/v1"] }
 */
export function GET(request: Request): Response {
  return protectedResourceHandler({
    // The address agents reach, not the one this server may use itself
    authServerUrls: [`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
  })(request)
}

/** Lets an agent that runs in a browser read the answer from another origin. */
export const OPTIONS = metadataCorsOptionsRequestHandler()
