import Link from 'next/link'
import { memo } from 'react'

import { PAGE_FRAME_CLASS, PageHeader } from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'
import {
  SIDEBAR_PAGES,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'

interface PageTurnedOffProps {
  pageId: SidebarPageId
  /** The title of the page, where it is not the name of its link. */
  title?: string
}

/**
 * Stands in for a page the user has turned off, and leads to its switch.
 * Rendered by the pages themselves after {@link isPageOff}, before they load
 * anything.
 *
 * @example
 * <PageTurnedOff pageId="focus" />
 */
export const PageTurnedOff = memo(function PageTurnedOff({
  pageId,
  title = SIDEBAR_PAGES[pageId].label,
}: PageTurnedOffProps) {
  return (
    <div className={PAGE_FRAME_CLASS}>
      <PageHeader title={title} />
      <div className="space-y-4">
        <p>
          {SIDEBAR_PAGES[pageId].label} is turned off. What you saved is kept.
        </p>
        <Button asChild>
          <Link href={ROUTES.SETTINGS}>Open Settings</Link>
        </Button>
      </div>
    </div>
  )
})
