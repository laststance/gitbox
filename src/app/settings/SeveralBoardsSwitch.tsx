'use client'

import { memo, useState } from 'react'

import { Switch } from '@/components/ui/switch'
import { setRepositoriesOnSeveralBoards } from '@/lib/actions/user-settings'

import {
  SEVERAL_BOARDS_HINT_ID,
  SEVERAL_BOARDS_ID,
  SeveralBoardsSection,
} from './SeveralBoardsSection'
import { useSwitchSaves } from './useSwitchSaves'

interface SeveralBoardsSwitchProps {
  /** What the server has stored, `null` when it could not be read. */
  isAllowedOnServer: boolean | null
}

/**
 * The switch that lets a repository be on several boards. Rendered by
 * {@link SettingsClient}.
 *
 * Without a stored value it is disabled: a press would save a choice the user
 * has not seen.
 *
 * @example
 * <SeveralBoardsSwitch isAllowedOnServer={false} />
 */
export const SeveralBoardsSwitch = memo(function SeveralBoardsSwitch({
  isAllowedOnServer,
}: SeveralBoardsSwitchProps) {
  const [stored, setStored] = useState(isAllowedOnServer)
  // The page is sent again after a save, and when the user comes back to it
  const [adopted, setAdopted] = useState(isAllowedOnServer)
  if (adopted !== isAllowedOnServer) {
    setAdopted(isAllowedOnServer)
    setStored(isAllowedOnServer)
  }
  const { presses, save } = useSwitchSaves({
    action: 'setRepositoriesOnSeveralBoards',
    send: setRepositoriesOnSeveralBoards,
    onSaved: ({ isAllowed }) => setStored(isAllowed),
  })
  const isUnreadable = stored === null

  return (
    <SeveralBoardsSection
      {...(isUnreadable && {
        hint: 'This setting could not be loaded. Reload the page.',
      })}
    >
      <Switch
        id={SEVERAL_BOARDS_ID}
        aria-describedby={SEVERAL_BOARDS_HINT_ID}
        disabled={isUnreadable}
        checked={presses.at(-1) ?? stored ?? false}
        onCheckedChange={(isAllowed) => void save(isAllowed)}
      />
    </SeveralBoardsSection>
  )
})
