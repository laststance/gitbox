/**
 * Unit Tests: where an agent is told to sign in
 *
 * An agent that got a 401 reads this address, and it compares `resource` with
 * the address it called. The proxy in front of the app may use another host
 * inside, so the public one has to come out.
 *
 * @see src/app/.well-known/oauth-protected-resource/api/mcp/route.ts
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test, vi } from 'vitest'

import {
  GET,
  OPTIONS,
} from '@/app/.well-known/oauth-protected-resource/api/mcp/route'
import { MCP_RESOURCE_METADATA_PATH } from '@/lib/constants/routes'

vi.mock('@/lib/env', () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.example' },
}))

describe('the metadata of the MCP server', () => {
  test('names the MCP server by its public address, and Supabase Auth as the place to sign in', async () => {
    // Arrange: how the request looks behind the platform's proxy
    const request = new Request(
      `http://10.0.0.1:3000${MCP_RESOURCE_METADATA_PATH}`,
      {
        headers: {
          'x-forwarded-host': 'gitbox.example',
          'x-forwarded-proto': 'https',
        },
      },
    )

    // Act
    const response = GET(request)

    // Assert
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      resource: 'https://gitbox.example/api/mcp',
      authorization_servers: ['https://project.supabase.example/auth/v1'],
    })
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  test('answers the preflight of an agent that runs in a browser', () => {
    expect(OPTIONS().headers.get('access-control-allow-origin')).toBe('*')
  })

  // The 401 names the path as a string; the folder is what answers it
  test('stands at the path the MCP server names in its 401', () => {
    expect(
      existsSync(
        join(process.cwd(), 'src/app', MCP_RESOURCE_METADATA_PATH, 'route.ts'),
      ),
    ).toBe(true)
  })
})
