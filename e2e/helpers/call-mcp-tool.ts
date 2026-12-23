import { expect } from '@playwright/test'

import { serverFetch } from './server-fetch'

let requestId = 0

/**
 * POST one `tools/call` JSON-RPC envelope to the MCP server.
 *
 * @param name - The tool.
 * @param args - Its arguments.
 * @param accessToken - The agent's token; without one the request carries no
 *   `Authorization` header.
 * @returns The answer, its body not read yet.
 * @example
 * const refusal = await postToMcp('list_boards', {}, undefined) // => 401
 */
export async function postToMcp(
  name: string,
  args: Record<string, unknown>,
  accessToken: string | undefined,
): Promise<Response> {
  return serverFetch('/api/mcp', {
    method: 'POST',
    headers: {
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      // The transport refuses a POST that cannot take an event stream
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: ++requestId,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  })
}

/**
 * Call a tool as a signed-in agent and unwrap its payload.
 *
 * The streamable-HTTP transport frames the answer as SSE, so the JSON-RPC
 * response is parsed out of the `data:` line; the tool result itself is the
 * JSON text inside `result.content[0]`.
 *
 * @param name - The tool.
 * @param args - Its arguments.
 * @param accessToken - The agent's token.
 * @returns What the tool answered, a refusal of the tool included.
 * @example
 * await callMcpTool('list_boards', {}, agent.accessToken) // => { ok: true, boards: [...] }
 */
export async function callMcpTool(
  name: string,
  args: Record<string, unknown>,
  accessToken: string,
): Promise<Record<string, unknown>> {
  const response = await postToMcp(name, args, accessToken)
  expect(response.status).toBe(200)

  const body = await response.text()
  const dataLine = body.split('\n').find((line) => line.startsWith('data:'))
  expect(dataLine, 'SSE response carries a data line').toBeTruthy()

  const rpc = JSON.parse(dataLine!.slice('data:'.length)) as {
    result?: { content?: { type: string; text: string }[] }
  }
  const text = rpc.result?.content?.[0]?.text
  expect(text, 'tool result carries JSON text').toBeTruthy()

  return JSON.parse(text!) as Record<string, unknown>
}
