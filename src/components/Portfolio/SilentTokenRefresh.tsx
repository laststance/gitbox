'use client'

import { memo, useEffect } from 'react'

import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { refreshGitHubTokenOfPage } from '@/lib/utils/handle-github-token-missing'
import { reloadPage } from '@/lib/utils/reload-page'

/**
 * Leaves for GitHub to get a new token, and comes back to the same address.
 *
 * Exists because the user is still signed in to GitBox when GitHub refuses the
 * token: there is nothing to ask them. Rendered by {@link PortfolioUnavailable}
 * in place of the repositories, and starts as soon as it is on the page.
 *
 * A tab in the background waits until the user looks at it, and asks the
 * server again then. The refresh route takes one try in ten minutes: the
 * second of two tabs would end on the login page.
 *
 * @returns The line that stands there until the browser has left.
 * @example
 * <SilentTokenRefresh />
 */
export const SilentTokenRefresh = memo(function SilentTokenRefresh() {
  useEffect(() => {
    if (document.visibilityState === 'visible') {
      refreshGitHubTokenOfPage()
      return
    }
    // Not GitHub right away: the other tab can have got the token by then
    document.addEventListener('visibilitychange', reloadPage)
    return (): void =>
      document.removeEventListener('visibilitychange', reloadPage)
  }, [])

  return <p role="status">Renewing access to your GitHub account…</p>
}, areServerRenderedPropsEqual)
