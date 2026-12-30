'use client'

import * as Sentry from '@sentry/nextjs'
import { memo, useOptimistic, useTransition } from 'react'
import { toast } from 'sonner'

import { useOffPageIds } from '@/components/PageSwitches'
import { Switch } from '@/components/ui/switch'
import { setPageSwitch } from '@/lib/actions/user-settings'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import { pageSwitchesReceived } from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { reloadPage } from '@/lib/utils/reload-page'
import { settleWithin } from '@/lib/utils/settle-within'

import { PageSwitchSection } from './PageSwitchSection'

interface SwitchPress {
  pageId: SidebarPageId
  isOn: boolean
}

/**
 * The switches of the pages in `/settings`. Rendered by {@link SettingsClient}.
 *
 * A switch moves at once and the links follow when the server has answered. A
 * refused save puts it back. It is not disabled meanwhile, so it keeps the
 * focus, and the next one can be pressed: Next.js sends one save after another,
 * and each answer holds all pages.
 *
 * @example
 * <PageSwitchList />
 */
export const PageSwitchList = memo(function PageSwitchList() {
  const dispatch = useAppDispatch()
  const [, startSave] = useTransition()
  const [shownOffPageIds, showPress] = useOptimistic(
    useOffPageIds(),
    applyPress,
  )

  const save = ({ pageId, isOn }: SwitchPress): void =>
    startSave(async () => {
      showPress({ pageId, isOn })
      const request = setPageSwitch(pageId, isOn)
      // Not after the wait below: an answer that comes too late for it counts
      request.then(
        (answer) => {
          if (answer.success) dispatch(pageSwitchesReceived(answer.data))
        },
        // The wait below has this failure too
        () => undefined,
      )

      const outcome = await settleWithin(request, SERVER_ANSWER_TIME_LIMIT_MS)
      if (outcome.status !== 'answered') {
        reportUnconfirmedSwitch(outcome.status)
      } else if (!outcome.answer.success) {
        toast.error('The switch was not saved', {
          description: outcome.answer.error,
        })
      }
    })

  return (
    <PageSwitchSection
      renderSwitch={(pageId, ids) => (
        <Switch
          {...ids}
          checked={!shownOffPageIds.includes(pageId)}
          onCheckedChange={(isOn) => save({ pageId, isOn })}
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

/** The save may have landed: the switch shows what is known, and this why. */
function reportUnconfirmedSwitch(status: 'failed' | 'overdue'): void {
  Sentry.captureMessage('A page switch got no answer', {
    level: 'warning',
    tags: { action: 'setPageSwitch', status },
  })
  toast.warning('Could not confirm that the change was saved', {
    id: 'page-switch-unconfirmed',
    description: 'Reload the page to see what was saved.',
    duration: TOAST_WITH_ACTION_DURATION_MS,
    action: { label: 'Reload page', onClick: reloadPage },
  })
}
