'use client'

import { memo, useState } from 'react'

import { Switch } from '@/components/ui/switch'
import { useSwitchSaves } from '@/hooks/use-switch-saves'
import { setRepositoriesOnSeveralBoards } from '@/lib/actions/user-settings'

import {
  SEVERAL_BOARDS_HINT_ID,
  SEVERAL_BOARDS_ID,
  SeveralBoardsSection,
} from './SeveralBoardsSection'

/** What is stored, and when that was so by the clock of the server. */
export interface SeveralBoardsSetting {
  isAllowed: boolean
  /** Before a read, after a write. Of two answers the later one is right. */
  at: number
}

interface SeveralBoardsSwitchProps {
  /** What the page has read, `null` when it could not be. */
  loaded: SeveralBoardsSetting | null
}

/**
 * The switch that lets a repository be on several boards. Rendered by
 * {@link SettingsClient}.
 *
 * Without a stored value it is disabled: a press would save a choice the user
 * has not seen.
 *
 * @example
 * <SeveralBoardsSwitch loaded={{ isAllowed: false, at: 1798628400000 }} />
 */
export const SeveralBoardsSwitch = memo(function SeveralBoardsSwitch({
  loaded,
}: SeveralBoardsSwitchProps) {
  const [saved, setSaved] = useState<SeveralBoardsSetting | null>(null)
  const { presses, save } = useSwitchSaves({
    action: 'setRepositoriesOnSeveralBoards',
    send: setRepositoriesOnSeveralBoards,
    onSaved: setSaved,
  })
  // The page is sent again after a save, and another browser may have saved
  // since: a boolean alone would not tell which of the two is newer
  const latest = saved && (!loaded || saved.at >= loaded.at) ? saved : loaded
  const isUnreadable = latest === null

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
        checked={presses.at(-1) ?? latest?.isAllowed ?? false}
        onCheckedChange={(isAllowed) => void save(isAllowed)}
      />
    </SeveralBoardsSection>
  )
})
