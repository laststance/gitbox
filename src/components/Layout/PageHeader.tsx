/**
 * What every page beside the sidebar begins with: its box, its title, one
 * line about it and what the page offers.
 *
 * Not a Client Component: the skeletons are drawn by the server, which cannot
 * read a string from a file that says `'use client'`.
 */

import { memo, type ReactNode } from 'react'

import { OnboardingBeacon } from '@/components/Onboarding/OnboardingBeacon'

/**
 * The box of a page. Not centered: every title begins at the same place, also
 * on a page whose content is narrow, and where the title of a board begins.
 */
export const PAGE_FRAME_CLASS = 'max-w-screen-2xl px-4 pt-4 pb-8 sm:px-6'

/** The title of a page, as large as the title of a board. */
export const PAGE_TITLE_CLASS =
  'text-foreground text-xl font-bold wrap-break-word sm:text-2xl'

/**
 * The title and the beacon beside it. min-w-0: a long title takes two lines and
 * leaves the beacon in sight.
 */
export const PAGE_TITLE_ROW_CLASS = 'flex items-start gap-1.5 *:first:min-w-0'

/** The line under the title. */
export const PAGE_DESCRIPTION_CLASS =
  'text-muted-foreground text-sm wrap-break-word'

/** The heading of a part of a page, one step below its title. */
export const PAGE_SECTION_TITLE_CLASS = 'text-lg leading-6 font-semibold'

interface PageHeaderRowProps {
  /** The title and the line under it. */
  children: ReactNode
  /** What stands at the end of the row: a button, or how far a list is. */
  action?: ReactNode
}

/**
 * The row of {@link PageHeader}, for a page whose title is no plain text: the
 * list of boards, where the user edits it, and the skeletons.
 *
 * Below 640px the action stands under the texts. min-w-0: from 640px on the
 * texts give way to the action, and a word that is wider than its line breaks.
 *
 * @param props.children - The title and the line under it.
 * @param props.action - What the page offers, at the end of the row.
 * @example
 * <PageHeaderRow action={<Button>Create Board</Button>}>
 *   <BoardsPageHeader initialTitle={null} initialSubtitle={null} />
 * </PageHeaderRow>
 */
export const PageHeaderRow = memo(function PageHeaderRow({
  children,
  action,
}: PageHeaderRowProps) {
  return (
    <header className="mb-6 flex flex-col gap-x-6 gap-y-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">{children}</div>
      {action}
    </header>
  )
})

interface PageHeaderProps {
  title: string
  /** One line about the page. */
  description?: string
  action?: ReactNode
}

/**
 * The header of a page beside the sidebar: title, one line, one action.
 *
 * Rendered by every page that has the sidebar but the board, which has a
 * header of its own with the same title. `page-header.spec.ts` measures that
 * all titles are at one place.
 *
 * @param props.title - The name of the page, its `h1`.
 * @param props.description - One line about the page.
 * @param props.action - What the page offers, at the end of the row.
 * @example
 * <PageHeader title="Settings" description="Each change is saved at once." />
 */
export const PageHeader = memo(function PageHeader({
  title,
  description,
  action,
}: PageHeaderProps) {
  return (
    <PageHeaderRow action={action}>
      <div className={PAGE_TITLE_ROW_CLASS}>
        <h1 className={PAGE_TITLE_CLASS}>{title}</h1>
        <OnboardingBeacon />
      </div>
      {description && <p className={PAGE_DESCRIPTION_CLASS}>{description}</p>}
    </PageHeaderRow>
  )
})
