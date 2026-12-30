/**
 * Vigil
 *
 * The repositories that need a look, and why. What GitHub says about their
 * builds, commits and visitors is a promise, so the page does not wait for it.
 */

import type { Metadata } from 'next'

import { PortfolioUnavailable } from '@/components/Portfolio/PortfolioUnavailable'
import { VigilPage } from '@/components/Portfolio/VigilPage'
import { ROUTES } from '@/lib/constants/routes'
import { loadVigil } from '@/lib/portfolio/load-vigil'

export const metadata: Metadata = {
  title: 'Vigil',
  description: 'Which repositories need you, and which only look maintained',
}

export default async function VigilRoute() {
  const load = await loadVigil()

  return load.status === 'ready' ? (
    <VigilPage portfolio={load.portfolio} factsById={load.factsById} />
  ) : (
    <PortfolioUnavailable title="Vigil" route={ROUTES.VIGIL} load={load} />
  )
}
