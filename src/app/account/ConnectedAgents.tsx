'use client'

import { Plug } from 'lucide-react'
import Link from 'next/link'
import { memo, useCallback, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { LocalDate } from '@/components/LocalDate'
import { Button } from '@/components/ui/button'
import { disconnectAgent } from '@/lib/actions/agent-connections'
import { AUTH_SILENT_MESSAGE } from '@/lib/constants/agent-connections'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { ROUTES } from '@/lib/constants/routes'

import type { ConnectedAgent } from './load-connected-agents'

interface ConnectedAgentsProps {
  /** The agents, or `null` when the list could not be read. */
  agents: ConnectedAgent[] | null
}

/**
 * The AI agents that may work on the user's boards, each with Disconnect.
 *
 * Rendered by {@link AccountClient}. A disconnected agent leaves the list
 * when the server has answered. The keyboard focus then goes to the heading,
 * because the button that had it is gone.
 *
 * @param props.agents - The agents, newest first.
 * @returns A section of the account page.
 * @example
 * <ConnectedAgents agents={[{ clientId: '8ffe…', name: 'Claude Code (gitbox)', connectedAt: '2026-12-23T11:52:10Z' }]} />
 */
export const ConnectedAgents = memo(function ConnectedAgents({
  agents,
}: ConnectedAgentsProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [disconnected, setDisconnected] = useState<ConnectedAgent[]>([])
  // By the moment it was allowed as well: an agent that is allowed again after
  // a Disconnect is a new entry, also while this page stays open
  const connected = agents?.filter(
    (agent) =>
      !disconnected.some(
        ({ clientId, connectedAt }) =>
          clientId === agent.clientId && connectedAt === agent.connectedAt,
      ),
  )

  const handleDisconnected = useCallback((agent: ConnectedAgent) => {
    setDisconnected((agentsSoFar) => [...agentsSoFar, agent])
    headingRef.current?.focus()
    toast.success(`${agent.name} is disconnected`)
  }, [])

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="flex items-center gap-2 text-2xl leading-none font-semibold tracking-tight outline-none"
        >
          <Plug className="h-5 w-5" aria-hidden="true" />
          Connected Agents
        </h2>
        <p className="text-muted-foreground text-sm">
          AI agents that can work on your boards.{' '}
          <Link
            href={ROUTES.DOCS_MCP}
            className={`${LINK_TEXT_CLASS} underline underline-offset-4`}
          >
            How to connect one
          </Link>
        </p>
      </div>

      {connected === undefined && (
        <p className="text-muted-foreground text-sm">
          Could not load your agents. Reload the page to try again.
        </p>
      )}
      {connected?.length === 0 && (
        <p className="text-muted-foreground text-sm">No agent is connected.</p>
      )}
      {connected !== undefined && connected.length > 0 && (
        <ul className="divide-border border-border divide-y border-y">
          {connected.map((agent) => (
            <ConnectedAgentRow
              key={agent.clientId}
              agent={agent}
              onDisconnected={handleDisconnected}
            />
          ))}
        </ul>
      )}
    </section>
  )
})

interface ConnectedAgentRowProps {
  agent: ConnectedAgent
  onDisconnected: (agent: ConnectedAgent) => void
}

/** One agent. Its request runs apart from those of the other rows. */
const ConnectedAgentRow = memo(function ConnectedAgentRow({
  agent,
  onDisconnected,
}: ConnectedAgentRowProps) {
  const [isDisconnecting, startDisconnectTransition] = useTransition()

  const handleDisconnect = useCallback(() => {
    startDisconnectTransition(async () => {
      const result = await disconnectAgent(agent.clientId).catch(() => null)
      if (result?.success) {
        onDisconnected(agent)
      } else {
        toast.error(result?.error ?? AUTH_SILENT_MESSAGE)
      }
    })
  }, [agent, onDisconnected])

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-foreground font-medium wrap-anywhere">
          {agent.name}
        </p>
        <p className="text-muted-foreground text-sm">
          Connected <LocalDate isoDate={agent.connectedAt} dateStyle="medium" />
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0"
        onClick={handleDisconnect}
        disabled={isDisconnecting}
        aria-label={`Disconnect ${agent.name}`}
      >
        {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
      </Button>
    </li>
  )
})
