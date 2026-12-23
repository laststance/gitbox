/**
 * Consent Page
 *
 * Where a user lets an AI agent use the MCP server with their account. The
 * agent opens the sign-in of Supabase Auth in the browser, and Supabase Auth
 * sends the browser here with the id of the request
 * (`authorization_url_path` in supabase/config.toml, and the same setting in
 * the dashboard of production).
 *
 * Any program can register with any name, so the page says that the name is
 * not checked and shows where the answer goes.
 */

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { requireClaims } from '@/lib/auth/require-claims'
import {
  AGENT_REQUEST_GONE_MESSAGE,
  AUTH_SILENT_MESSAGE,
} from '@/lib/constants/agent-connections'
import { ROUTES } from '@/lib/constants/routes'
import {
  describeAgentReturnAddress,
  isAgentReturnAddress,
} from '@/lib/utils/agent-return-address'
import { didAuthRefuse } from '@/lib/utils/did-auth-refuse'
import { getClaimsDisplayInfo } from '@/lib/utils/get-claims-display-info'
import { toAgentName } from '@/lib/utils/to-agent-name'
import { authorizationIdSchema } from '@/lib/validations/agent-connections'

import { AgentConsent } from './AgentConsent'

export const metadata: Metadata = {
  title: 'Connect an Agent',
  description: 'Let an AI agent work on your GitBox boards',
  // The address holds the id of one request
  robots: { index: false },
}

interface ConsentPageProps {
  searchParams: Promise<{ authorization_id?: string | string[] }>
}

export default async function ConsentPage({ searchParams }: ConsentPageProps) {
  const parsedId = authorizationIdSchema.safeParse(
    (await searchParams).authorization_id,
  )
  if (!parsedId.success) {
    return <ConsentFrame>{AGENT_REQUEST_GONE_MESSAGE}</ConsentFrame>
  }
  const authorizationId = parsedId.data

  // The proxy has sent a signed-out visitor to the login page already
  const { supabase, claims } = await requireClaims(
    `${ROUTES.LOGIN}?next=${encodeURIComponent(
      `${ROUTES.OAUTH_CONSENT}?authorization_id=${authorizationId}`,
    )}`,
  )

  const { data: agentRequest, error } =
    await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
  if (error) {
    return (
      <ConsentFrame>
        {didAuthRefuse(error)
          ? AGENT_REQUEST_GONE_MESSAGE
          : AUTH_SILENT_MESSAGE}
      </ConsentFrame>
    )
  }

  // Allowed before: Supabase Auth answers with the way back and asks nothing
  if ('redirect_url' in agentRequest) {
    if (!isAgentReturnAddress(agentRequest.redirect_url)) {
      return <ConsentFrame>{AGENT_REQUEST_GONE_MESSAGE}</ConsentFrame>
    }
    redirect(agentRequest.redirect_url)
  }

  return (
    <ConsentFrame>
      <AgentConsent
        authorizationId={authorizationId}
        agentName={toAgentName(agentRequest.client.name)}
        returnPlace={describeAgentReturnAddress(agentRequest.redirect_uri)}
        accountName={getClaimsDisplayInfo(claims).userName}
      />
    </ConsentFrame>
  )
}

/** The card in the middle of the page, for the question and for a refusal. */
function ConsentFrame({ children }: { children: ReactNode }) {
  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <div className="bg-card w-full max-w-md space-y-6 rounded-xl p-6 shadow-lg sm:p-8">
        <h1 className="text-foreground text-2xl font-bold">Connect an agent</h1>
        <div className="text-muted-foreground space-y-6">{children}</div>
      </div>
    </main>
  )
}
