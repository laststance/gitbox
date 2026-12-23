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

  test('tells a reader first that they need a GitBox of their own', () => {
    // Arrange
    render(<McpGuidePage />)

    // Assert
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('You need your own GitBox')
    expect(
      within(note).getByRole('link', { name: 'Getting Started' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/laststance/gitbox#getting-started',
    )
  })

  test('names the three variables the MCP server refuses to run without', () => {
    // Arrange
    render(<McpGuidePage />)

    // Assert
    const envLines = screen.getByRole('region', { name: '.env lines' })
    expect(envLines).toHaveTextContent('GITBOX_MCP_TOKEN=')
    expect(envLines).toHaveTextContent('GITBOX_MCP_OWNER_ID=')
    expect(envLines).toHaveTextContent('GITBOX_MCP_GITHUB_TOKEN=')
  })
})
