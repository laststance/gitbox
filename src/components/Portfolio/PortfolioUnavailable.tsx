import { cookies } from 'next/headers'
import Link from 'next/link'
import { memo } from 'react'

import { PAGE_FRAME_CLASS, PageHeader } from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'
import type { PortfolioLoad } from '@/lib/portfolio/load-portfolio'
import { REFRESH_ATTEMPT_COOKIE } from '@/lib/utils/refresh-attempt-cookie'

import { SilentTokenRefresh } from './SilentTokenRefresh'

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
 * Without a token GitHub accepts it gets a new one by itself, and asks the
 * user to sign in only when that has just been tried: the cookie of the
 * refresh route says so, for ten minutes.
 *
 * @example
 * <PortfolioUnavailable title="Focus Board" route="/focus" load={{ status: 'sign-in-needed' }} />
 */
export const PortfolioUnavailable = memo(async function PortfolioUnavailable({
  title,
  route,
  load,
}: PortfolioUnavailableProps) {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <PageHeader title={title} />
      {load.status === 'too-many-requests' ? (
        <p>{load.message}</p>
      ) : (await cookies()).has(REFRESH_ATTEMPT_COOKIE) ? (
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
        <SilentTokenRefresh />
      )}
    </div>
  )
})
