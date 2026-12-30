/**
 * MCP Server Guide
 *
 * How to connect an AI agent to one's boards. Readable without an account (`publicPaths` in src/proxy.ts), linked from the landing page's Navigation
 * and Footer, the sidebar and the account page. What the server does is
 * specified in SPEC.md §3.13.
 */

import { ArrowLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { ROUTES } from '@/lib/constants/routes'

import { CopyableCode } from './CopyableCode'
import { GuideRows } from './GuideRows'
import {
  CONNECT_COMMAND,
  EXAMPLE_REQUESTS,
  OWN_SERVER_STEPS,
  PROBLEMS,
  READING_TOOLS,
  SERVER_ADDRESS,
  SIGN_IN_COMMAND,
  WRITING_TOOLS,
} from './mcp-guide-content'

const PAGE_DESCRIPTION =
  'Connect an AI agent to your GitBox boards: one command, sign in, and see its tools.'

export const metadata: Metadata = {
  title: 'MCP Server',
  description: PAGE_DESCRIPTION,
}

const TEXT_LINK_CLASS = `${LINK_TEXT_CLASS} underline underline-offset-4`
const SECTION_HEADING_CLASS = 'text-foreground mb-4 text-2xl font-semibold'
const STEP_HEADING_CLASS = 'text-foreground mb-2 text-lg font-medium'
const INLINE_CODE_CLASS = 'text-foreground font-mono text-sm'
const STRONG_CLASS = 'text-foreground font-semibold'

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

      {/* 54ch: about 70 characters. The commands and the tables keep the width */}
      <main className="mx-auto max-w-3xl space-y-12 px-6 py-12 leading-relaxed [&_p]:max-w-[54ch] [&_ul]:max-w-[54ch]">
        <div>
          <h1 className="text-foreground text-4xl font-bold">MCP Server</h1>
          <p className="mt-4 text-lg">
            Let an AI agent work on your boards: add a repository, move its
            card, save a link, draft a v1 plan.
          </p>
        </div>

        <section aria-labelledby="set-up">
          <h2 id="set-up" className={SECTION_HEADING_CLASS}>
            Set up
          </h2>
          <ol className="list-decimal space-y-8 pl-6">
            <li>
              <h3 className={STEP_HEADING_CLASS}>Add GitBox to Claude Code</h3>
              <p>Run this in a terminal.</p>
              <CopyableCode title="Connect command" code={CONNECT_COMMAND} />
              <p>
                Any other MCP client needs this address only (Streamable HTTP):{' '}
                <code className={`${INLINE_CODE_CLASS} wrap-anywhere`}>
                  {SERVER_ADDRESS}
                </code>
              </p>
            </li>
            <li>
              <h3 className={STEP_HEADING_CLASS}>Sign in from your agent</h3>
              <p>Your browser opens GitBox. Sign in with GitHub if it asks.</p>
              <CopyableCode title="Sign-in command" code={SIGN_IN_COMMAND} />
              <p>
                Inside a session of Claude Code, run{' '}
                <code className={INLINE_CODE_CLASS}>/mcp</code> instead, choose{' '}
                <code className={INLINE_CODE_CLASS}>gitbox</code> and then{' '}
                <strong className={STRONG_CLASS}>Authenticate</strong>.
              </p>
            </li>
            <li>
              <h3 className={STEP_HEADING_CLASS}>Allow it</h3>
              <p>
                GitBox shows which agent asks and what it may do. Press{' '}
                <strong className={STRONG_CLASS}>Allow</strong>. The agent works
                on your boards from now on, and on nobody else&apos;s.
              </p>
            </li>
          </ol>
        </section>

        <section aria-labelledby="ask-your-agent">
          <h2 id="ask-your-agent" className={SECTION_HEADING_CLASS}>
            Ask your agent
          </h2>
          <p>
            For a new account these work as written, in this order. After that,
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

        <section aria-labelledby="disconnect">
          <h2 id="disconnect" className={SECTION_HEADING_CLASS}>
            Disconnect an agent
          </h2>
          <p>
            Your{' '}
            <Link href={ROUTES.ACCOUNT} className={TEXT_LINK_CLASS}>
              account page
            </Link>{' '}
            lists the agents you allowed. Press{' '}
            <strong className={STRONG_CLASS}>Disconnect</strong>, and the next
            call of that agent is refused. Signing out of GitBox leaves your
            agents connected.
          </p>
        </section>

        <section aria-labelledby="problems">
          <h2 id="problems" className={SECTION_HEADING_CLASS}>
            When it does not work
          </h2>
          <GuideRows rows={PROBLEMS} />
        </section>

        <section aria-labelledby="your-own">
          <h2 id="your-own" className={SECTION_HEADING_CLASS}>
            A GitBox of your own
          </h2>
          <p>
            If you run GitBox yourself, its MCP server works the same way after
            this setup. To get a GitBox that runs, follow{' '}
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
          <GuideRows rows={OWN_SERVER_STEPS} />
        </section>
      </main>
    </div>
  )
}
