'use client'

import { memo, useCallback, useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { FormError } from '@/components/ui/form-error'
import { allowAgent, denyAgent } from '@/lib/actions/agent-connections'
import { AUTH_SILENT_MESSAGE } from '@/lib/constants/agent-connections'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

interface AgentConsentProps {
  /** The request the buttons answer. */
  authorizationId: string
  /** What the agent calls itself, made fit to show. */
  agentName: string
  /** Where the browser goes after the answer, in words. */
  returnPlace: string
  /** The signed-in user, whose boards the agent would work on. */
  accountName: string
}

/** What the tools of the MCP server do, and what none of them does. */
const ALLOWED = [
  'Read your boards, cards, notes, comments, links and v1 plans, also those of private repositories',
  'Add public repositories, move cards, save links and add text to notes',
  'Draft a v1 plan, tick its steps and mark a repository v1 done',
] as const
const NOT_ALLOWED =
  'It cannot delete a board, a card or a note, and it cannot approve a v1 plan.'

/**
 * The question an agent makes the user answer: Allow or Deny.
 *
 * Rendered by the consent page for a request that is still open. Both answers
 * bring an address that belongs to the agent, and the browser goes there. An
 * agent with a scheme of its own (cursor://) opens beside the page, which
 * stays, so the page says that the answer was given.
 *
 * @param props - The request and the texts about it.
 * @returns The question with its two buttons, or what became of it.
 * @example
 * <AgentConsent authorizationId={id} agentName="Claude Code" returnPlace="this computer (localhost:3118)" accountName="octocat" />
 */
export const AgentConsent = memo(function AgentConsent({
  authorizationId,
  agentName,
  returnPlace,
  accountName,
}: AgentConsentProps) {
  const [answer, setAnswer] = useState<'allowed' | 'denied' | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startAnswerTransition] = useTransition()

  const giveAnswer = useCallback(
    (decision: 'allowed' | 'denied') => {
      startAnswerTransition(async () => {
        setErrorMessage(null)
        const result = await (decision === 'allowed' ? allowAgent : denyAgent)(
          authorizationId,
        ).catch(() => null)
        // A request that failed on the way says nothing about the answer
        if (!result?.success) {
          setErrorMessage(result?.error ?? AUTH_SILENT_MESSAGE)
          return
        }
        setAnswer(decision)
        window.location.assign(result.data.returnAddress)
      })
    },
    [authorizationId],
  )
  const handleAllow = useCallback(() => giveAnswer('allowed'), [giveAnswer])
  const handleDeny = useCallback(() => giveAnswer('denied'), [giveAnswer])

  if (answer !== null) {
    return (
      <p role="status">
        {answer === 'allowed'
          ? 'Connected. Go back to your agent.'
          : 'Not connected. You can close this page.'}
      </p>
    )
  }

  return (
    <>
      <p>
        <strong className="text-foreground font-semibold wrap-anywhere">
          {agentName}
        </strong>{' '}
        wants to work on the boards of{' '}
        <strong className="text-foreground font-semibold wrap-anywhere">
          {accountName}
        </strong>
        .
      </p>
      <p>
        The agent chose its name itself, and GitBox has not checked it. Allow it
        only if you just asked your agent to connect.
      </p>

      <div>
        <h2 className="text-foreground mb-2 font-medium">It will be able to</h2>
        <ul className="list-disc space-y-1 pl-5">
          {ALLOWED.map((ability) => (
            <li key={ability}>{ability}</li>
          ))}
        </ul>
        <p className="mt-2">{NOT_ALLOWED}</p>
      </div>

      <p className="wrap-anywhere">
        Your answer goes to{' '}
        <strong className="text-foreground font-semibold">{returnPlace}</strong>
        . You can disconnect the agent on your account page at any time.
      </p>

      <FormError message={errorMessage} />

      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <Button
          className="text-foreground sm:flex-1"
          variant="outline"
          onClick={handleDeny}
          disabled={isPending}
        >
          Deny
        </Button>
        <Button
          className="sm:flex-1"
          onClick={handleAllow}
          disabled={isPending}
        >
          Allow
        </Button>
      </div>
    </>
  )
}, areServerRenderedPropsEqual)
