import { memo, type ReactNode } from 'react'

import { PAGE_SECTION_TITLE_CLASS } from '@/components/Layout/PageHeader'
import { Label } from '@/components/ui/label'
import {
  SIDEBAR_PAGE_IDS,
  SIDEBAR_PAGES,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'

/** What a switch does beside its page. */
const HINTS: Partial<Record<SidebarPageId, string>> = {
  boards: 'Hides the link only. Sign-in still ends there.',
  favorites: 'Also hides the star on your boards.',
}

const toSwitchId = (id: SidebarPageId): string => `page-switch-${id}`
const toHintId = (id: SidebarPageId): string | undefined =>
  HINTS[id] && `${toSwitchId(id)}-hint`

interface PageSwitchSectionProps {
  /** Draws the switch of a page with these ids, or what stands in for it. */
  renderSwitch: (
    id: SidebarPageId,
    ids: { id: string; 'aria-describedby': string | undefined },
  ) => ReactNode
}

/**
 * The section "Pages" of `/settings`: a row for each page of the sidebar.
 *
 * Rendered by {@link PageSwitchList} with switches and by the skeleton of the
 * page without them, so nothing moves when the page arrives. Not a Client
 * Component: the skeleton is drawn by the server.
 *
 * @example
 * <PageSwitchSection renderSwitch={(id, ids) => <Switch key={id} {...ids} />} />
 */
export const PageSwitchSection = memo(function PageSwitchSection({
  renderSwitch,
}: PageSwitchSectionProps) {
  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h2 className={PAGE_SECTION_TITLE_CLASS}>Pages</h2>
        <p className="text-muted-foreground text-sm">
          Turn off what you do not use. Saved for your account.
        </p>
      </div>
      <div className="bg-card divide-y rounded-lg border">
        {SIDEBAR_PAGE_IDS.map((id) => (
          <div
            key={id}
            className="flex items-center justify-between gap-6 px-4 py-3"
          >
            <div className="min-w-0 space-y-1">
              <Label htmlFor={toSwitchId(id)}>{SIDEBAR_PAGES[id].label}</Label>
              {HINTS[id] && (
                <p id={toHintId(id)} className="text-muted-foreground text-sm">
                  {HINTS[id]}
                </p>
              )}
            </div>
            {renderSwitch(id, {
              id: toSwitchId(id),
              'aria-describedby': toHintId(id),
            })}
          </div>
        ))}
      </div>
    </section>
  )
})
