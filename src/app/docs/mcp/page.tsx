/**
 * MCP Server Guide
 *
 * How to connect an AI agent to a GitBox of one's own. Readable without an
 * account (`publicPaths` in src/proxy.ts), linked from the landing page's
 * Navigation and Footer. What the server does is specified in SPEC.md §3.13.
 */

import { ArrowLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { ROUTES } from '@/lib/constants/routes'

import { CopyableCode } from './CopyableCode'
import { GuideRows } from './GuideRows'
import {
  AGENT_PROBLEMS,
  CHECK_COMMAND,
  CHECK_PROBLEMS,
  CONNECT_COMMAND,
  ENV_LINES,
  ENV_VARIABLES,
  EXAMPLE_REQUESTS,
  READING_TOOLS,
  WRITING_TOOLS,
} from './mcp-guide-content'

const PAGE_DESCRIPTION =
  'Connect an AI agent to your own GitBox: set up the MCP server, check it, and see its tools.'

export const metadata: Metadata = {
  title: 'MCP Server',
  description: PAGE_DESCRIPTION,
}

const TEXT_LINK_CLASS = `${LINK_TEXT_CLASS} underline underline-offset-4`
const SECTION_HEADING_CLASS = 'text-foreground mb-4 text-2xl font-semibold'
const STEP_HEADING_CLASS = 'text-foreground mb-2 text-lg font-medium'
const INLINE_CODE_CLASS = 'text-foreground font-mono text-sm'

export default function McpGuidePage() {
  return (
    <div className="bg-background text-muted-foreground min-h-screen">
      <header className="border-border border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4 text-sm">
          <Link
            href={ROUTES.HOME}
            className="hover:text-foreground flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            GitBox
          </Link>
          <a
            href="https://github.com/laststance/gitbox"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground transition-colors"
          >
            GitHub
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-12 px-6 py-12 leading-relaxed">
        <div>
          <h1 className="text-foreground text-4xl font-bold">MCP Server</h1>
          <p className="mt-4 text-lg">
            Let an AI agent work on your boards: add a repository, move its
            card, save a link, draft a v1 plan.
          </p>
          <div
            role="note"
            className="border-border bg-card mt-6 rounded-lg border p-4"
          >
            <p>
              <strong className="text-foreground font-semibold">
                You need your own GitBox.
              </strong>{' '}
              The MCP server works for one account, the one it is set up with.
              On gitbox-laststance.vercel.app that is the maintainer, so signing
              in there does not give you access. This guide starts from a GitBox
              that runs. To get there, follow{' '}
              <a
                href="https://github.com/laststance/gitbox#getting-started"
                target="_blank"
                rel="noopener noreferrer"
                className={TEXT_LINK_CLASS}
              >
                Getting Started
              </a>
              .
            </p>
          </div>
        </div>

        <section aria-labelledby="set-up">
          <h2 id="set-up" className={SECTION_HEADING_CLASS}>
            Set up
          </h2>
          <p>
            The commands use{' '}
            <code className={INLINE_CODE_CLASS}>http://localhost:3008</code>,
            the address of <code className={INLINE_CODE_CLASS}>pnpm dev</code>.
            If you deployed your GitBox, use its address instead.
          </p>
          <ol className="mt-6 list-decimal space-y-8 pl-6">
            <li>
              <h3 className={STEP_HEADING_CLASS}>Add three variables</h3>
              <p>
                Put them in <code className={INLINE_CODE_CLASS}>.env</code> and
                restart GitBox. For a deployed GitBox, set them at your host and
                deploy again.
              </p>
              <CopyableCode title=".env lines" code={ENV_LINES} />
              <GuideRows rows={ENV_VARIABLES} />
            </li>
            <li>
              <h3 className={STEP_HEADING_CLASS}>Check the server</h3>
              <p>
                The answer starts with 200 and lists your boards. If it does
                not, see{' '}
                <a href="#problems" className={TEXT_LINK_CLASS}>
                  When it does not work
                </a>
                .
              </p>
              <CopyableCode title="Check command" code={CHECK_COMMAND} />
            </li>
            <li>
              <h3 className={STEP_HEADING_CLASS}>Connect Claude Code</h3>
              <p>
                Any other MCP client needs the same two things: the address
                (Streamable HTTP) and the Authorization header.
              </p>
              <CopyableCode title="Connect command" code={CONNECT_COMMAND} />
            </li>
            <li>
              <h3 className={STEP_HEADING_CLASS}>Start a new session</h3>
              <p>
                Run <code className={INLINE_CODE_CLASS}>/mcp</code> in it.{' '}
                <code className={INLINE_CODE_CLASS}>gitbox</code> is listed as
                connected.
              </p>
            </li>
          </ol>
        </section>

        <section aria-labelledby="ask-your-agent">
          <h2 id="ask-your-agent" className={SECTION_HEADING_CLASS}>
            Ask your agent
          </h2>
          <p>
            On a new GitBox these work as written, in this order. After that,
            name your own repositories and boards.
          </p>
          <ul className="text-foreground my-4 list-disc space-y-2 pl-6">
            {EXAMPLE_REQUESTS.map((request) => (
              <li key={request} className="wrap-break-word">
                {request}
              </li>
            ))}
          </ul>
          <p>An agent drafts a v1 plan. Only you approve it, on the card.</p>
        </section>

        <section aria-labelledby="tools">
          <h2 id="tools" className={SECTION_HEADING_CLASS}>
            Tools
          </h2>
          <h3 className={STEP_HEADING_CLASS}>Read</h3>
          <GuideRows rows={READING_TOOLS} />
          <h3 className={`${STEP_HEADING_CLASS} mt-8`}>Change</h3>
          <GuideRows rows={WRITING_TOOLS} />
        </section>

        <section aria-labelledby="problems">
          <h2 id="problems" className={SECTION_HEADING_CLASS}>
            When it does not work
          </h2>
          <h3 className={STEP_HEADING_CLASS}>The check command answers</h3>
          <GuideRows rows={CHECK_PROBLEMS} />
          <h3 className={`${STEP_HEADING_CLASS} mt-8`}>Your agent reports</h3>
          <GuideRows rows={AGENT_PROBLEMS} />
        </section>
      </main>
    </div>
  )
}
