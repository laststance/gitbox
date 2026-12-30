/**
 * Project Cockpit
 *
 * Next action, note and services of every repository that is on a board. As
 * on Repository Inbox the counts of issues and pull requests are a promise,
 * so the page does not wait for them.
 */

import type { Metadata } from 'next'

import { OnboardingHost } from '@/components/Onboarding'
import { PageTurnedOff } from '@/components/PageSwitches'
import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'
import { ProjectCockpit } from '@/components/Portfolio/ProjectCockpit'
import { getUserPresets } from '@/lib/actions/user-presets'
import { requireClaims } from '@/lib/auth/require-claims'
import { ROUTES } from '@/lib/constants/routes'
import { isPageOff } from '@/lib/page-switches/load-page-switches'
import { loadPortfolio } from '@/lib/portfolio/load-portfolio'

export const metadata: Metadata = {
  title: 'Project Cockpit',
  description: 'Next action, note and services of each repository on a board',
}

export default async function CockpitPage() {
  if (await isPageOff('cockpit')) return <PageTurnedOff pageId="cockpit" />

  const { claims } = await requireClaims()
  const [load, presets] = await Promise.all([
    loadPortfolio(({ cards }) => cards.length > 0),
    getUserPresets(),
  ])

  return (
    <OnboardingHost pageId="cockpit">
      {load.status === 'ready' ? (
        <ProjectCockpit
          portfolio={load.portfolio}
          cardsWithoutRepository={load.cardsWithoutRepository}
          // Without the labels a link shows its type, which is no reason to fail
          customLinkTypes={
            presets.success
              ? presets.data.map(({ value, label }) => ({ value, label }))
              : []
          }
          userId={claims.sub}
        />
      ) : (
        <PortfolioUnavailable
          title="Project Cockpit"
          route={ROUTES.COCKPIT}
          load={load}
        />
      )}
    </OnboardingHost>
  )
}
