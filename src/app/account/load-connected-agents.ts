import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { createModuleLogger } from '@/lib/logger'
import type { Database } from '@/lib/supabase/types'
import type { ISOTimestamp } from '@/lib/types/domain-primitives'
import { settleWithin } from '@/lib/utils/settle-within'
import { toAgentName } from '@/lib/utils/to-agent-name'

const log = createModuleLogger('connected-agents')

/** An AI agent the user let use the MCP server with their account. */
export interface ConnectedAgent {
  /** The id Supabase Auth gave the agent when it registered. */
  clientId: string
  /** What the agent calls itself, made fit to show. */
  name: string
  /** When the user allowed it. */
  connectedAt: ISOTimestamp
}

/** The account page does not wait longer than this for the list. */
const AGENT_LIST_TIME_LIMIT_MS = 5_000

/** The part of an answer of Supabase Auth that the page shows. */
const grantsSchema = z.array(
  z.object({
    client: z.object({ id: z.string(), name: z.string().nullish() }),
    granted_at: z.string(),
  }),
)

/**
 * The agents of a user, newest first, for the account page.
 *
 * Supabase Auth keeps the list. The page shows the rest of the account also
 * when that list cannot be read, so this never throws and never waits for
 * more than {@link AGENT_LIST_TIME_LIMIT_MS}.
 *
 * @param supabase - The client of the signed-in user.
 * @returns The agents, or `null` when the list could not be read. An empty
 *   list also stands for a project whose OAuth server is switched off.
 * @example
 * await loadConnectedAgents(supabase)
 * // => [{ clientId: '8ffe…', name: 'Claude Code (gitbox)', connectedAt: '2026-12-23T11:52:10Z' }]
 */
export async function loadConnectedAgents(
  supabase: SupabaseClient<Database>,
): Promise<ConnectedAgent[] | null> {
  const outcome = await settleWithin(
    supabase.auth.oauth.listGrants(),
    AGENT_LIST_TIME_LIMIT_MS,
  )
  if (outcome.status !== 'answered') {
    log.error({ outcome }, 'Connected agents: no answer')
    return null
  }
  const { data, error } = outcome.answer
  if (error?.code === 'feature_disabled') return []
  const parsed = grantsSchema.safeParse(data)
  if (error || !parsed.success) {
    log.error({ error: error ?? parsed.error }, 'Connected agents unreadable')
    return null
  }
  return parsed.data
    .map(({ client, granted_at }) => ({
      clientId: client.id,
      name: toAgentName(client.name),
      connectedAt: granted_at,
    }))
    .toSorted(
      (left, right) =>
        Date.parse(right.connectedAt) - Date.parse(left.connectedAt),
    )
}
