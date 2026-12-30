/**
 * Vigil
 *
 * The repositories that need a look, and why. What GitHub says about their
 * builds, commits and visitors is a promise, so the page does not wait for it.
 */

import type { Metadata } from 'next'

import { OnboardingHost } from '@/components/Onboarding'
import { PageTurnedOff } from '@/components/PageSwitches'
import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'
import { VigilPage } from '@/components/Portfolio/VigilPage'
import { ROUTES } from '@/lib/constants/routes'
import { isPageOff } from '@/lib/page-switches/load-page-switches'
import { loadVigil } from '@/lib/portfolio/load-vigil'

export const metadata: Metadata = {
  title: 'Vigil',
  description: 'Which repositories need you, and which only look maintained',
}

export default async function VigilRoute() {
  if (await isPageOff('vigil')) return <PageTurnedOff pageId="vigil" />

  const load = await loadVigil()

  return (
    <OnboardingHost pageId="vigil">
      {load.status === 'ready' ? (
        <VigilPage portfolio={load.portfolio} factsById={load.factsById} />
      ) : (
        <PortfolioUnavailable title="Vigil" route={ROUTES.VIGIL} load={load} />
      )}
    </OnboardingHost>
  )
}
