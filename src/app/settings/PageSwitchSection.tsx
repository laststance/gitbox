import { memo, type ReactNode } from 'react'

import { PAGE_SECTION_TITLE_CLASS } from '@/components/Layout/PageHeader'
import { Label } from '@/components/ui/label'
import {
  SIDEBAR_PAGE_IDS,
  SIDEBAR_PAGES,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'
import { ONBOARDING_PAGE_IDS } from '@/lib/page-switches/model'

/** The two sections with a switch for each page. */
const SECTIONS = {
  page: {
    title: 'Pages',
    description: 'Turn off what you do not use. Saved for your account.',
    pageIds: SIDEBAR_PAGE_IDS,
    /** Read before the name of the page: two switches have that name. */
    spokenPrefix: '',
    hints: {
      boards: 'Hides the link only. Sign-in still ends there.',
      favorites: 'Also hides the star on your boards.',
    },
  },
  onboarding: {
    title: 'Onboarding',
    description:
      'Show the button that plays it beside the title of a page. Saved for your account.',
    pageIds: ONBOARDING_PAGE_IDS,
    spokenPrefix: 'Onboarding of ',
    hints: {},
  },
} satisfies Record<string, Section<SidebarPageId>>

interface Section<PageId extends SidebarPageId> {
  title: string
  description: string
  pageIds: readonly PageId[]
  spokenPrefix: string
  hints: Partial<Record<SidebarPageId, string>>
}

type SectionId = keyof typeof SECTIONS

/** The pages that have a switch in a section. */
export type PageIdOfSection<Id extends SectionId> =
  (typeof SECTIONS)[Id]['pageIds'][number]

interface PageSwitchSectionProps<Id extends SectionId> {
  section: Id
  /** Draws the switch of a page with these ids, or what stands in for it. */
  renderSwitch: (
    pageId: PageIdOfSection<Id>,
    ids: { id: string; 'aria-describedby': string | undefined },
  ) => ReactNode
}

/**
 * A section of `/settings` with a row for each page: "Pages" or "Onboarding".
 *
 * Rendered by {@link PageSwitchList} and {@link OnboardingSwitchList} with
 * switches and by the skeleton of the page without them, so nothing moves when
 * the page arrives. Not a Client Component: the skeleton is drawn by the server.
 *
 * @example
 * <PageSwitchSection section="page" renderSwitch={(id, ids) => <Switch key={id} {...ids} />} />
 */
export const PageSwitchSection = memo(function PageSwitchSection<
  Id extends SectionId,
>({ section, renderSwitch }: PageSwitchSectionProps<Id>) {
  const { title, description, spokenPrefix }: Section<SidebarPageId> =
    SECTIONS[section]
  const pageIds: readonly PageIdOfSection<Id>[] = SECTIONS[section].pageIds
  const hints: Section<SidebarPageId>['hints'] = SECTIONS[section].hints

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h2 className={PAGE_SECTION_TITLE_CLASS}>{title}</h2>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <div className="bg-card divide-y rounded-lg border">
        {pageIds.map((pageId) => {
          const switchId = `${section}-switch-${pageId}`
          const hint = hints[pageId]
          const hintId = hint && `${switchId}-hint`
          return (
            <div
              key={pageId}
              className="flex items-center justify-between gap-6 px-4 py-3"
            >
              <div className="min-w-0 space-y-1">
                <Label htmlFor={switchId}>
                  {spokenPrefix && (
                    <span className="sr-only">{spokenPrefix}</span>
                  )}
                  {SIDEBAR_PAGES[pageId].label}
                </Label>
                {hint && (
                  <p id={hintId} className="text-muted-foreground text-sm">
                    {hint}
                  </p>
                )}
              </div>
              {renderSwitch(pageId, {
                id: switchId,
                'aria-describedby': hintId,
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}) as <Id extends SectionId>(props: PageSwitchSectionProps<Id>) => ReactNode
