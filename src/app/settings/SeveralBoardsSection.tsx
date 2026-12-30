import { memo, type ReactNode } from 'react'

import { PAGE_SECTION_TITLE_CLASS } from '@/components/Layout/PageHeader'
import { Label } from '@/components/ui/label'

/** Ids of the switch and of its text. */
export const SEVERAL_BOARDS_ID = 'several-boards'
export const SEVERAL_BOARDS_HINT_ID = 'several-boards-hint'

interface SeveralBoardsSectionProps {
  /** What the switch does, or why it cannot be used. */
  hint?: string
  /** The switch, or what stands in for it. */
  children: ReactNode
}

/**
 * The section "Boards" of `/settings`. Rendered by {@link SeveralBoardsSwitch}
 * with its switch and by the skeleton of the page without one. Not a Client
 * Component: the skeleton is drawn by the server.
 *
 * @example
 * <SeveralBoardsSection><Switch id={SEVERAL_BOARDS_ID} /></SeveralBoardsSection>
 */
export const SeveralBoardsSection = memo(function SeveralBoardsSection({
  hint = 'Add a repository that is on another board already. Its note, links, comment and v1 plan are the same on every board. Turning this off keeps the cards you have.',
  children,
}: SeveralBoardsSectionProps) {
  return (
    <section className="space-y-3">
      <h2 className={PAGE_SECTION_TITLE_CLASS}>Boards</h2>
      <div className="bg-card flex items-center justify-between gap-6 rounded-lg border p-4">
        <div className="min-w-0 space-y-1">
          {/* leading-tight: on a phone it takes two lines */}
          <Label htmlFor={SEVERAL_BOARDS_ID} className="leading-tight">
            Repositories on Several Boards
          </Label>
          <p
            id={SEVERAL_BOARDS_HINT_ID}
            className="text-muted-foreground text-sm"
          >
            {hint}
          </p>
        </div>
        {children}
      </div>
    </section>
  )
})
