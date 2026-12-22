/**
 * Unit Tests: which security events become a Sentry issue
 *
 * Sentry counts every captured message as an event of an issue. An audit
 * record of something that went well, sent that way, is an issue that grows
 * with use: GITBOX-1J was flagged as escalating because an agent used the MCP
 * tools.
 *
 * @see src/lib/security-events.ts
 */

import * as Sentry from '@sentry/nextjs'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { runTool, type McpToolContext } from '@/lib/mcp/tools'
import { logSecurityEvent } from '@/lib/security-events'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  logger: { info: vi.fn() },
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

/** `runTool` reads the owner of the context and nothing else. */
const CONTEXT = { ownerId: 'user-1' } as McpToolContext

describe('security events in Sentry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('a tool call that went well is a log and raises no issue', async () => {
    // Act
    await runTool(CONTEXT, 'list_boards', async () => ({ ok: true }))

    // Assert
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
    expect(Sentry.captureException).not.toHaveBeenCalled()
    expect(Sentry.logger.info).toHaveBeenCalledExactlyOnceWith(
      'security: mcp_tool_call',
      {
        category: 'security',
        security_event: 'mcp_tool_call',
        tool: 'list_boards',
        userId: 'user-1',
        ok: true,
      },
    )
  })

  test('a tool call that was refused is a log too: the agent has its answer', async () => {
    // Act
    await runTool(CONTEXT, 'get_project_info', async () => ({
      ok: false,
      code: 'CARD_NOT_FOUND',
      error: 'No card holds this repository',
    }))

    // Assert
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
    expect(Sentry.captureException).not.toHaveBeenCalled()
    expect(Sentry.logger.info).toHaveBeenCalledExactlyOnceWith(
      'security: mcp_tool_call',
      expect.objectContaining({ tool: 'get_project_info', ok: false }),
    )
  })

  test('a tool that broke raises an issue of its own, and the agent does not see the reason', async () => {
    // Arrange
    const failure = new Error('relation "projectinfo" does not exist')

    // Act
    const answer = await runTool(CONTEXT, 'move_card', async () => {
      throw failure
    })

    // Assert
    expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(failure, {
      tags: { action: 'mcp.move_card' },
    })
    expect(JSON.stringify(answer)).not.toContain('projectinfo')
  })

  test('a sign-in that went well is a log and raises no issue', () => {
    // Act
    logSecurityEvent('login_success', { userId: 'user-1' })

    // Assert
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
    expect(Sentry.logger.info).toHaveBeenCalledExactlyOnceWith(
      'security: login_success',
      {
        category: 'security',
        security_event: 'login_success',
        userId: 'user-1',
      },
    )
  })

  test.each([
    { type: 'login_failure', level: 'warning' },
    { type: 'unauthorized_access', level: 'warning' },
    { type: 'rate_limited', level: 'warning' },
    { type: 'logout', level: 'info' },
    { type: 'account_deleted', level: 'info' },
  ] as const)(
    '$type still is a message with the level $level',
    ({ type, level }) => {
      // Act
      logSecurityEvent(type, { path: '/boards' })

      // Assert
      expect(Sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
        `security: ${type}`,
        {
          level,
          tags: { category: 'security', security_event: type },
          extra: { path: '/boards' },
        },
      )
      expect(Sentry.logger.info).not.toHaveBeenCalled()
    },
  )
})
