'use client'

import { memo } from 'react'

import { useOffPageIds } from '@/components/PageSwitches'
import { Switch } from '@/components/ui/switch'
import { useSwitchSaves } from '@/hooks/use-switch-saves'
import { setPageSwitch } from '@/lib/actions/user-settings'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import { pageSwitchesReceived } from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppDispatch } from '@/lib/redux/store'

import { PageSwitchSection } from './PageSwitchSection'

interface SwitchPress {
  pageId: SidebarPageId
  isOn: boolean
}

/**
 * The switches of the pages in `/settings`. Rendered by {@link SettingsClient}.
 *
 * A switch moves at once and the links follow when the server has answered.
 * Each answer holds all pages.
 *
 * @example
 * <PageSwitchList />
 */
export const PageSwitchList = memo(function PageSwitchList() {
  const dispatch = useAppDispatch()
  const { presses, save } = useSwitchSaves({
    action: 'setPageSwitch',
    send: async ({ pageId, isOn }: SwitchPress) => setPageSwitch(pageId, isOn),
    onSaved: (switches) => dispatch(pageSwitchesReceived(switches)),
  })
  const shownOffPageIds = presses.reduce(applyPress, useOffPageIds())

  return (
    <PageSwitchSection
      section="page"
      renderSwitch={(pageId, ids) => (
        <Switch
          {...ids}
          checked={!shownOffPageIds.includes(pageId)}
          onCheckedChange={(isOn) => void save({ pageId, isOn })}
        />
      )}
    />
  )
})

/** Lays a press over the pages that are off. */
function applyPress(
  offPageIds: readonly SidebarPageId[],
  { pageId, isOn }: SwitchPress,
): readonly SidebarPageId[] {
  const others = offPageIds.filter((id) => id !== pageId)
  return isOn ? others : [...others, pageId]
}
