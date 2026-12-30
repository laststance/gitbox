'use client'

import { memo } from 'react'

import { useOnboardingPageIds } from '@/components/PageSwitches'
import { Switch } from '@/components/ui/switch'
import { useSwitchSaves } from '@/hooks/use-switch-saves'
import { setOnboardingSwitch } from '@/lib/actions/user-settings'
import type { OnboardingPageId } from '@/lib/page-switches/model'
import { pageSwitchesReceived } from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppDispatch } from '@/lib/redux/store'

import { PageSwitchSection } from './PageSwitchSection'

interface OnboardingPress {
  pageId: OnboardingPageId
  isOn: boolean
}

/**
 * The switches of the onboardings in `/settings`. Rendered by
 * {@link SettingsClient}.
 *
 * On brings the button beside the title of the page back, also after the
 * onboarding was finished. Off hides it without playing.
 *
 * @example
 * <OnboardingSwitchList />
 */
export const OnboardingSwitchList = memo(function OnboardingSwitchList() {
  const dispatch = useAppDispatch()
  const { presses, save } = useSwitchSaves({
    action: 'setOnboardingSwitch',
    send: async ({ pageId, isOn }: OnboardingPress) =>
      setOnboardingSwitch(pageId, isOn),
    onSaved: (switches) => dispatch(pageSwitchesReceived(switches)),
  })
  const offeredPageIds = useOnboardingPageIds()

  return (
    <PageSwitchSection
      section="onboarding"
      renderSwitch={(pageId, ids) => (
        <Switch
          {...ids}
          // The last press for the page, until the server has answered it
          checked={
            presses.findLast((press) => press.pageId === pageId)?.isOn ??
            offeredPageIds.includes(pageId)
          }
          onCheckedChange={(isOn) => void save({ pageId, isOn })}
        />
      )}
    />
  )
})
