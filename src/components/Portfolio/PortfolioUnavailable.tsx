import Link from 'next/link'
import { memo } from 'react'

import { PAGE_FRAME_CLASS, PageHeader } from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'
import type { PortfolioLoad } from '@/lib/portfolio/load-portfolio'

interface PortfolioUnavailableProps {
  /** The name of the page. */
  title: string
  /** Its path: signing in leads back to it. */
  route: string
  /** Why there are no repositories to show. */
  load: Exclude<PortfolioLoad, { status: 'ready' }>
}

/**
 * Stands in for a page whose repositories could not be read, and says what to
 * do. Rendered by the pages `/inbox`, `/focus`, `/cockpit` and `/vigil`.
 *
 * @example
 * <PortfolioUnavailable title="Focus Board" route="/focus" load={{ status: 'sign-in-needed' }} />
 */
export const PortfolioUnavailable = memo(function PortfolioUnavailable({
  title,
  route,
  load,
}: PortfolioUnavailableProps) {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <PageHeader title={title} />
      {load.status === 'sign-in-needed' ? (
        <div className="space-y-4">
          <p>
            GitBox has no access to your GitHub account any more. Sign in again
            to see your repositories.
          </p>
          <Button asChild>
            <Link href={`${ROUTES.LOGIN}?next=${route}`}>Sign in</Link>
          </Button>
        </div>
      ) : (
        <p>{load.message}</p>
      )}
    </div>
  )
})
