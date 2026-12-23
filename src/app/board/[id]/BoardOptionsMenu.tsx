'use client'

import {
  Link,
  LoaderCircle,
  MoreHorizontal,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { memo, type Ref } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { COARSE_HIT_TARGET_CLASS } from '@/lib/constants/touch-target'

interface BoardOptionsMenuProps {
  /** Opens the Board Settings dialog */
  onOpenSettings: () => void
  /** Copies the address of the board */
  onCopyLink: () => void
  /** Reads every repository of the board from GitHub again */
  onRefresh: () => void
  /** The board is being read from GitHub: the button shows it */
  isRefreshing: boolean
  /** Refresh from GitHub cannot be chosen now */
  isRefreshDisabled: boolean
  /** The button, which takes the focus back when Board Settings closes */
  triggerRef?: Ref<HTMLButtonElement>
}

/**
 * The "…" at the end of a board's header: Board Settings, Copy Link and
 * Refresh from GitHub.
 *
 * Exists because the header held five outlined buttons of two sizes, and the
 * one used most (Add Repositories) looked like the other four. These three
 * are needed now and then. Rendered by {@link BoardPageClient}.
 *
 * The menu closes before GitHub has answered, so a refresh is shown on the
 * button itself.
 *
 * @param onOpenSettings - Called for Board Settings.
 * @param onCopyLink - Called for Copy Link.
 * @param onRefresh - Called for Refresh from GitHub.
 * @param isRefreshing - Whether a refresh of the board is running.
 * @param isRefreshDisabled - Whether Refresh from GitHub is off.
 * @param triggerRef - Receives the button.
 * @returns The button with its menu.
 * @example
 * <BoardOptionsMenu
 *   onOpenSettings={boardSettings.open}
 *   onCopyLink={handleCopyBoardLink}
 *   onRefresh={handleRefreshBoard}
 *   isRefreshing={false}
 *   isRefreshDisabled={repoCards.length === 0}
 * />
 */
export const BoardOptionsMenu = memo(function BoardOptionsMenu({
  onOpenSettings,
  onCopyLink,
  onRefresh,
  isRefreshing,
  isRefreshDisabled,
  triggerRef,
}: BoardOptionsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          variant="outline"
          size="icon"
          className={`size-8 ${COARSE_HIT_TARGET_CLASS}`}
          aria-label="Board options"
          aria-busy={isRefreshing}
        >
          {isRefreshing ? (
            <LoaderCircle className="animate-spin" aria-hidden />
          ) : (
            <MoreHorizontal aria-hidden />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={onOpenSettings}>
          <Settings aria-hidden />
          Board Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCopyLink}>
          <Link aria-hidden />
          Copy Link
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onRefresh} disabled={isRefreshDisabled}>
          <RefreshCw aria-hidden />
          Refresh from GitHub
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
})
