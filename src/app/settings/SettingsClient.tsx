/**
 * Settings Client Component
 *
 * How GitBox looks in this browser: Compact Mode. For the account: whether a
 * repository can be on several boards ({@link SeveralBoardsSwitch}), which pages
 * the user has ({@link PageSwitchList}) and which of them offer their onboarding
 * ({@link OnboardingSwitchList}). The theme is chosen in the sidebar.
 */

'use client'

import Link from 'next/link'
import { memo } from 'react'

import {
  PAGE_FRAME_CLASS,
  PAGE_SECTION_TITLE_CLASS,
} from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useMounted } from '@/hooks/use-mounted'
import { ROUTES } from '@/lib/constants/routes'
import {
  selectCompactMode,
  setCompactMode,
} from '@/lib/redux/slices/settingsSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

import { OnboardingSwitchList } from './OnboardingSwitchList'
import { PageSwitchList } from './PageSwitchList'
import { SettingsHeader } from './SettingsHeader'
import {
  SeveralBoardsSwitch,
  type SeveralBoardsSetting,
} from './SeveralBoardsSwitch'

const COMPACT_MODE_ID = 'compact-mode'
const COMPACT_MODE_HINT_ID = 'compact-mode-hint'

interface SettingsClientProps {
  /** Read by the page, `null` when it could not be. */
  severalBoards: SeveralBoardsSetting | null
}

/**
 * The page `/settings`. A switch works and is stored the moment it is
 * pressed, so the page has no button to save.
 *
 * @example
 * <SettingsClient severalBoards={{ isAllowed: false, at: 1798628400000 }} />
 */
export const SettingsClient = memo(function SettingsClient({
  severalBoards,
}: SettingsClientProps) {
  const dispatch = useAppDispatch()
  const isMounted = useMounted()
  const isCompactMode = useAppSelector(selectCompactMode)

  return (
    <div className={PAGE_FRAME_CLASS}>
      <SettingsHeader />

      <div className="max-w-2xl space-y-6">
        <section className="space-y-3">
          <h2 className={PAGE_SECTION_TITLE_CLASS}>Display</h2>
          <div className="bg-card flex items-center justify-between gap-6 rounded-lg border p-4">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={COMPACT_MODE_ID}>Compact Mode</Label>
              <p
                id={COMPACT_MODE_HINT_ID}
                className="text-muted-foreground text-sm"
              >
                Reduce spacing and card sizes for more content on screen. In
                this browser only.
              </p>
            </div>
            <Switch
              id={COMPACT_MODE_ID}
              aria-describedby={COMPACT_MODE_HINT_ID}
              // The server cannot know what this browser stored: off, until
              // the page has hydrated
              checked={isMounted && isCompactMode}
              onCheckedChange={(isChecked) =>
                dispatch(setCompactMode(isChecked))
              }
            />
          </div>
        </section>

        <SeveralBoardsSwitch loaded={severalBoards} />

        <PageSwitchList />

        <OnboardingSwitchList />

        {/* One link that looks like a button: a button inside a link is two
            stops for the Tab key that do the same thing */}
        <Button asChild variant="outline">
          <Link href={ROUTES.BOARDS}>Back to Boards</Link>
        </Button>
      </div>
    </div>
  )
}, areServerRenderedPropsEqual)
