/**
 * GitBox MCP endpoint — agent-facing Model Context Protocol server.
 *
 * Lets an AI agent do first-party board operations with the same invariants
 * as the UI: "add the drinkgo repository to the Laststance board", "add the
 * Supabase/Resend/Vercel dashboard URLs to its project note", "which
 * repository is closest to v1?".
 *
 * Access: every GitBox user connects their own agent. It signs in through the
 * OAuth server of Supabase Auth, the user allows it on `/oauth/consent`, and
 * each request carries the access token it got. {@link verifyAgentToken}
 * turns that token into the user before the MCP handler sees the request; a
 * request without one is answered 401 with the address of the metadata that
 * says where to sign in. Operations run as that user on the service-role
 * client (RLS does not apply; the owner filter is re-applied in
 * `src/lib/mcp/`). Repository identity is verified with
 * `GITBOX_MCP_GITHUB_TOKEN`; the route refuses to serve without it (503), so
 * the cookie-token fallback inside the verification cores can never run on
 * this path.
 *
 * Transport: stateless JSON-RPC over POST (every POST opens a fresh
 * transport). GET/DELETE are exported but answered 405 by the SDK, matching
 * the canonical stateless serving.
 */

import { createMcpHandler, withMcpAuth } from 'mcp-handler'

import { MCP_RESOURCE_METADATA_PATH } from '@/lib/constants/routes'
import { env } from '@/lib/env'
import { verifyAgentToken } from '@/lib/mcp/auth'
import { mcpError } from '@/lib/mcp/errors'
import { registerGitboxTools, type McpToolContext } from '@/lib/mcp/tools'
import { registerV1Tools } from '@/lib/mcp/v1-tools'
import { createAdminClient } from '@/lib/supabase/server'

import packageJson from '../../../../package.json'

export const runtime = 'nodejs'
// Identity verification plus the unconfirmed-id backfill can chain ~25
// GitHub calls on one add (≈ 27 s at worst), after up to 10 s for the two
// questions to Supabase Auth about the token.
export const maxDuration = 45

/** What the server tells an agent about itself. */
const SERVER_OPTIONS = {
  serverInfo: { name: 'gitbox', version: packageJson.version },
  instructions:
    'GitBox board and project memory server. It works on the boards of the ' +
    'user who allowed this connection. Repository arguments are ' +
    '"owner/name". Call list_boards before add_repository_to_board or ' +
    'list_columns, and list_link_presets before add_project_links. ' +
    'Only public repositories can be added here; the user adds private ones ' +
    'in GitBox. ' +
    'A v1 plan says when a repository is finished: read it with ' +
    'get_project_info, draft it with set_v1_definition, and work only on a ' +
    'plan the owner approved. ' +
    'Failures answer { ok: false, error, code, hints } — read hints and retry.',
}

/**
 * Serve one request of an agent whose token was verified.
 *
 * Called by {@link serveSignedInAgent}. The tools take their context when
 * they are registered, so each request gets a handler of its own and never
 * meets the user of another request.
 *
 * @param request - The request, with `auth` set by `withMcpAuth`.
 * @returns The MCP handler's response.
 * @throws When it is called without a verified user, which only a direct call
 *   could do.
 */
async function serveAgent(request: Request): Promise<Response> {
  const ownerId = request.auth?.extra?.['userId']
  const clientId = request.auth?.clientId
  const githubToken = env.GITBOX_MCP_GITHUB_TOKEN
  if (typeof ownerId !== 'string' || !clientId || !githubToken) {
    throw new Error('The MCP handler ran without a verified agent')
  }
  const ctx: McpToolContext = {
    supabase: createAdminClient(),
    ownerId,
    clientId,
    githubToken,
  }
  const handler = createMcpHandler((server) => {
    registerGitboxTools(server, ctx)
    registerV1Tools(server, ctx)
  }, SERVER_OPTIONS)
  return handler(request)
}

/** {@link serveAgent} behind the check of the access token. */
const serveSignedInAgent = withMcpAuth(
  serveAgent,
  async (_request, bearerToken) => verifyAgentToken(bearerToken),
  { required: true, resourceMetadataPath: MCP_RESOURCE_METADATA_PATH },
)

/**
 * Shared gate for every method.
 *
 * @param request - The incoming request (any method).
 * @returns
 * - 503 `MCP_DISABLED` without `GITBOX_MCP_GITHUB_TOKEN`, before anybody is
 *   sent to sign in
 * - 401 with `WWW-Authenticate` when the caller has to sign in
 * - 500 when Supabase Auth did not answer
 * - the MCP handler's response otherwise
 */
async function handle(request: Request): Promise<Response> {
  if (!env.GITBOX_MCP_GITHUB_TOKEN) {
    return Response.json(
      mcpError(
        'MCP_DISABLED',
        'The GitBox MCP endpoint is not configured (GITBOX_MCP_GITHUB_TOKEN is unset)',
      ),
      { status: 503, headers: { 'cache-control': 'no-store' } },
    )
  }

  const response = await serveSignedInAgent(request)
  // Board contents and refusals must not sit in a shared cache
  const headers = new Headers(response.headers)
  headers.set('cache-control', 'no-store')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/**
 * `GET /api/mcp` — stateless serving has no stream to open.
 *
 * Runs the shared {@link handle} gate. Past it the MCP SDK answers 405,
 * matching the canonical stateless serving (no SSE stream exists without a
 * session).
 *
 * @param request - The incoming request.
 * @returns 401/500/503 from the gate, or the SDK's 405.
 * @example
 * ```sh
 * curl -i https://gitbox-laststance.vercel.app/api/mcp
 * # => 401, WWW-Authenticate: Bearer … resource_metadata="…"
 * ```
 */
export async function GET(request: Request): Promise<Response> {
  return handle(request)
}

/**
 * `POST /api/mcp` — the JSON-RPC entry point agents call.
 *
 * Runs the shared {@link handle} gate. Authenticated requests open a fresh
 * transport per call (stateless) and dispatch `initialize`, `tools/list`,
 * `tools/call` and `server/discover`; the tool envelope is framed as an SSE
 * `data:` line, though the transport may answer terminal responses as plain
 * JSON under the newer MCP spec.
 *
 * @param request - The incoming request; carries the agent's access token.
 * @returns 401/500/503 from the gate, or the framed JSON-RPC result.
 * @example
 * ```sh
 * curl -X POST https://gitbox-laststance.vercel.app/api/mcp \
 *   -H 'Authorization: Bearer <access token>' \
 *   -H 'Accept: application/json, text/event-stream' \
 *   -H 'Content-Type: application/json' \
 *   -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_boards","arguments":{}}}'
 * ```
 */
export async function POST(request: Request): Promise<Response> {
  return handle(request)
}

/**
 * `DELETE /api/mcp` — no session exists to tear down.
 *
 * Runs the shared {@link handle} gate. Past it the MCP SDK answers 405: the
 * transport is stateless, so there is no session to delete.
 *
 * @param request - The incoming request.
 * @returns 401/500/503 from the gate, or the SDK's 405.
 * @example
 * ```sh
 * curl -X DELETE https://gitbox-laststance.vercel.app/api/mcp \
 *   -H 'Authorization: Bearer <access token>'
 * # => 405 Method Not Allowed
 * ```
 */
export async function DELETE(request: Request): Promise<Response> {
  return handle(request)
}
