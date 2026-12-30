/**
 * Repository Inbox
 *
 * Every repository of the user on GitHub and the stage each one has.
 * The page waits for the list only. The counts of issues and pull requests
 * are a promise: React sends them in the same response when they are there.
 */

import type { Metadata } from 'next'

import { OnboardingHost } from '@/components/Onboarding'
import { PageTurnedOff } from '@/components/PageSwitches'
import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'
import { RepositoryInbox } from '@/components/Portfolio/RepositoryInbox'
import { ROUTES } from '@/lib/constants/routes'
import { isPageOff } from '@/lib/page-switches/load-page-switches'
import { loadPortfolio } from '@/lib/portfolio/load-portfolio'

export const metadata: Metadata = {
  title: 'Repository Inbox',
  description: 'Give every GitHub repository a stage',
}

export default async function InboxPage() {
  if (await isPageOff('inbox')) return <PageTurnedOff pageId="inbox" />

  const load = await loadPortfolio()
  return (
    <OnboardingHost pageId="inbox">
      {load.status === 'ready' ? (
        <RepositoryInbox portfolio={load.portfolio} />
      ) : (
        <PortfolioUnavailable
          title="Repository Inbox"
          route={ROUTES.INBOX}
          load={load}
        />
      )}
    </OnboardingHost>
  )
}
