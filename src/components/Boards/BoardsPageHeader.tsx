'use client'

import { memo } from 'react'
import { toast } from 'sonner'

import {
  PAGE_DESCRIPTION_CLASS,
  PAGE_TITLE_CLASS,
  PAGE_TITLE_ROW_CLASS,
} from '@/components/Layout/PageHeader'
import { OnboardingBeacon } from '@/components/Onboarding/OnboardingBeacon'
import { InlineEditableText } from '@/components/ui/inline-editable-text'
import {
  updateBoardsPageSubtitle,
  updateBoardsPageTitle,
} from '@/lib/actions/user-settings'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import {
  BOARDS_PAGE_DEFAULTS,
  BOARDS_PAGE_SUBTITLE_MAX_LENGTH,
  BOARDS_PAGE_TITLE_MAX_LENGTH,
} from '@/lib/validations/user-settings'

interface BoardsPageHeaderProps {
  initialTitle: string | null
  initialSubtitle: string | null
}

/**
 * Title and subtitle of the /boards page, which the user edits in place.
 * Displays user-customized title and subtitle, falling back to defaults.
 * Rendered inside {@link PageHeaderRow}, which says how the texts give way to
 * "Create Board": the user may write 50 and 100 characters without a space.
 * Persists changes to user_settings table via server actions.
 *
 * @param initialTitle - Custom title from DB, or null for default
 * @param initialSubtitle - Custom subtitle from DB, or null for default
 * @example
 * <BoardsPageHeader initialTitle={null} initialSubtitle={null} />
 * // Renders "My Boards" and default subtitle, both click-to-edit
 */
export const BoardsPageHeader = memo<BoardsPageHeaderProps>(
  function BoardsPageHeader({ initialTitle, initialSubtitle }) {
    return (
      <>
        <div className={PAGE_TITLE_ROW_CLASS}>
          <InlineEditableText
            value={initialTitle || BOARDS_PAGE_DEFAULTS.title}
            onSave={async (newTitle) => {
              const result = await updateBoardsPageTitle(newTitle)
              if (!result.success) {
                toast.error(result.error)
                throw new Error(result.error)
              }
            }}
            maxLength={BOARDS_PAGE_TITLE_MAX_LENGTH}
            as="h1"
            className={PAGE_TITLE_CLASS}
            inputClassName={PAGE_TITLE_CLASS}
            ariaLabel="Boards page title"
            data-testid="boards-page-title"
          />
          <OnboardingBeacon />
        </div>
        <InlineEditableText
          value={initialSubtitle || BOARDS_PAGE_DEFAULTS.subtitle}
          onSave={async (newSubtitle) => {
            const result = await updateBoardsPageSubtitle(newSubtitle)
            if (!result.success) {
              toast.error(result.error)
              throw new Error(result.error)
            }
          }}
          maxLength={BOARDS_PAGE_SUBTITLE_MAX_LENGTH}
          placeholder="Add a description..."
          as="p"
          className={PAGE_DESCRIPTION_CLASS}
          inputClassName={PAGE_DESCRIPTION_CLASS}
          ariaLabel="Boards page subtitle"
          data-testid="boards-page-subtitle"
        />
      </>
    )
  },
  areServerRenderedPropsEqual,
)
