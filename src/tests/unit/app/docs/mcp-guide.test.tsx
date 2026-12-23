/**
 * Unit Tests: the MCP Server guide (`/docs/mcp`)
 *
 * The guide lists the tools by hand. This file holds that list equal to the
 * tools the MCP server registers, so a tool that is added, renamed or removed
 * cannot leave an old guide behind. It compares names: whether the sentence
 * beside a name is still true needs a person.
 *
 * @see src/app/docs/mcp/page.tsx
 */

import type { McpServer } from '@modelcontextprotocol/server'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import McpGuidePage from '@/app/docs/mcp/page'
import { registerGitboxTools, type McpToolContext } from '@/lib/mcp/tools'
import { registerV1Tools } from '@/lib/mcp/v1-tools'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  logger: { info: vi.fn() },
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

/** The names the route registers, collected by a stand-in for the server. */
function registeredToolNames(): string[] {
  const names: string[] = []
  const server = {
    registerTool: (name: string) => names.push(name),
  } as unknown as McpServer
  // Registering reads nothing from the context: only a tool that runs does
  const context = {} as McpToolContext
  registerGitboxTools(server, context)
  registerV1Tools(server, context)
  return names
}

describe('MCP Server guide', () => {
  test('lists exactly the tools the MCP server has', () => {
    // Arrange
    render(<McpGuidePage />)

    // Act
    const toolsSection = screen.getByRole('region', { name: 'Tools' })
    const listedNames = within(toolsSection)
      .getAllByRole('term')
      .map((term) => term.textContent)

    // Assert
    expect(listedNames.toSorted()).toEqual(registeredToolNames().toSorted())
  })

  // Value: protects=a reader is not sent to run a GitBox of their own first;
  //   fails_when=the guide asks for a token or a setup before the command;
  //   why_new=until now it had to; seam=none; no_claim=that the command works
  test('starts with one command for the hosted GitBox, which needs no token', () => {
    // Arrange
    render(<McpGuidePage />)

    // Assert
    const setUp = screen.getByRole('region', { name: 'Set up' })
    expect(
      within(setUp).getByRole('region', { name: 'Connect command' }),
    ).toHaveTextContent(
      'claude mcp add --transport http --scope user gitbox \\ https://gitbox-laststance.vercel.app/api/mcp',
    )
    expect(setUp.textContent).not.toMatch(/token|header|GITBOX_/i)
  })

  test('says how to take the permission back', () => {
    // Arrange
    render(<McpGuidePage />)

    // Assert
    const disconnect = screen.getByRole('region', {
      name: 'Disconnect an agent',
    })
    expect(
      within(disconnect).getByRole('link', { name: 'account page' }),
    ).toHaveAttribute('href', '/account')
  })

  test("names what a GitBox of one's own needs", () => {
    // Arrange
    render(<McpGuidePage />)

    // Assert
    const ownGitBox = screen.getByRole('region', {
      name: 'A GitBox of your own',
    })
    expect(ownGitBox).toHaveTextContent('GITBOX_MCP_GITHUB_TOKEN')
    expect(ownGitBox).toHaveTextContent('/oauth/consent')
    expect(
      within(ownGitBox).getByRole('link', { name: 'Getting Started' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/laststance/gitbox#getting-started',
    )
  })
})
