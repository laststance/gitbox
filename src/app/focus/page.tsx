/**
 * Focus Board
 *
 * The repositories that are on a board or got a stage, in four columns.
 * The page waits for the list only. The counts of issues and pull requests
 * are a promise: React sends them in the same response when they are there.
 */

import type { Metadata } from 'next'

import { OnboardingHost } from '@/components/Onboarding'
import { PageTurnedOff } from '@/components/PageSwitches'
import { FocusBoard } from '@/components/Portfolio/FocusBoard'
import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'
import { ROUTES } from '@/lib/constants/routes'
import { isPageOff } from '@/lib/page-switches/load-page-switches'
import { isOnFocusBoard } from '@/lib/portfolio/focus-board'
import { loadPortfolio } from '@/lib/portfolio/load-portfolio'

export const metadata: Metadata = {
  title: 'Focus Board',
  description: 'Work on at most five repositories at a time',
}

export default async function FocusPage() {
  if (await isPageOff('focus')) return <PageTurnedOff pageId="focus" />

  const load = await loadPortfolio(isOnFocusBoard)
  return (
    <OnboardingHost pageId="focus">
      {load.status === 'ready' ? (
        <FocusBoard
          portfolio={load.portfolio}
          leftOutCount={load.cardsWithoutRepository.length}
        />
      ) : (
        <PortfolioUnavailable
          title="Focus Board"
          route={ROUTES.FOCUS}
          load={load}
        />
      )}
    </OnboardingHost>
  )
}
