'use client'

import {
  MoreHorizontal,
  ExternalLink,
  BarChart2,
  Gauge,
  Database,
  ArrowRightLeft,
  ListX,
  MessageSquare,
  MessageSquareOff,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import type React from 'react'
import { memo, useRef, useState } from 'react'

import { GithubIcon } from '@/components/icons/GithubIcon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCardDialogFocusReturn } from '@/hooks/board/useCardDialogFocusReturn'
import { ROUTES } from '@/lib/constants/routes'
import { ICON_TRIGGER_CLASS } from '@/lib/constants/touch-target'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
import { toRepositoryHref } from '@/lib/portfolio/to-repository-href'
import type { RepoCardId } from '@/lib/types/brands'

interface OverflowMenuProps {
  cardId: RepoCardId
  repoOwner?: string
  repoName?: string
  productionUrl?: string
  trackingUrl?: string
  supabaseUrl?: string
  onMoveToAnotherBoard?: (id: RepoCardId) => void
  /** Read this card's repository from GitHub and rewrite its snapshot. */
  onRefresh?: (id: RepoCardId) => void
  /**
   * Whether the card shows its comment section now: the item then says Hide
   * Comment, and Show Comment otherwise
   */
  isCommentShown?: boolean
  /** Callback when "Hide Comment" or "Show Comment" is chosen */
  onToggleComment?: (id: RepoCardId) => void
  /** Callback when repository is removed from board */
  onRemove?: (id: RepoCardId) => void
  /** V1 plan of the repository: only with one there are v1 plan items */
  v1Plan?: V1Plan | null
  /** A change of the v1 plan is on its way: its items wait */
  isV1PlanPending?: boolean
  /** Callback when "Edit v1 Plan" is chosen */
  onEditV1Plan?: (id: RepoCardId) => void
  /**
   * Callback when the v1 plan is cleared. After the confirmation it gets the
   * plan the question was about as `shownPlan`
   */
  onV1PlanAction?: (action: V1PlanAction, shownPlan?: V1Plan) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/**
 * Overflow Menu Component
 *
 * A dropdown menu component for the actions of a repository card on a board.
 * - Open on GitHub
 * - Open in Project Cockpit - The details of this repository there
 * - Open Production URL
 * - Open Tracking dashboard
 * - Open Supabase dashboard
 * - Refresh from GitHub - Rewrites the stored snapshot. The note stays.
 * - Move to Another Board - Keeps the note, links and comment
 * - Hide Comment / Show Comment - For this repository only. Keeps the text
 * - Edit v1 Plan - Only with a plan, in any state: a done plan has no other way to its text
 * - Clear v1 Plan - Only with a plan. Asks first: nothing brings it back
 * - Remove from Board - Deletes the card; the note, links and comment stay with the repository
 *
 * Note: "Edit Project Info" was consolidated into NoteModal (Issue #37)
 */
export const OverflowMenu = memo(function OverflowMenu({
  cardId,
  repoOwner,
  repoName,
  productionUrl,
  trackingUrl,
  supabaseUrl,
  onMoveToAnotherBoard,
  onRefresh,
  isCommentShown = true,
  onToggleComment,
  onRemove,
  v1Plan,
  isV1PlanPending = false,
  onEditV1Plan,
  onV1PlanAction,
  open,
  onOpenChange,
}: OverflowMenuProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  // The plan the confirmation asks about. Confirming sends this plan: one a
  // fetch put on the card meanwhile is refused. Kept after the dialog closes,
  // so its sentence stays the same while it fades out
  const [planToClear, setPlanToClear] = useState<V1Plan | null>(null)
  const [isAskingToClear, setIsAskingToClear] = useState(false)
  const { rememberCardSuccessor, handleCloseAutoFocus } =
    useCardDialogFocusReturn(cardId)
  // Set by an item that opens a dialog, until the menu has closed
  const isDialogOpeningRef = useRef(false)

  const githubUrl =
    repoOwner && repoName ? `https://github.com/${repoOwner}/${repoName}` : null
  // What the menu button calls its card: owner/name, or the name alone
  const repoLabel =
    repoOwner && repoName ? `${repoOwner}/${repoName}` : repoName

  /**
   * Handles the remove confirmation action.
   * Calls onRemove callback and closes the dialog.
   */
  const handleConfirmRemove = (): void => {
    // Before the card is gone: its neighbor takes the keyboard focus
    rememberCardSuccessor()
    onRemove?.(cardId)
    setShowDeleteDialog(false)
  }

  /**
   * Keeps the menu from taking the focus when one of its items opened a
   * dialog: the dialog holds the focus then, and gives it to the card when it
   * closes. Radix hands the focus to the menu button once the menu has faded
   * out, which can be after a dialog that was cancelled at once.
   */
  const handleMenuCloseAutoFocus = (event: Event): void => {
    if (isDialogOpeningRef.current) event.preventDefault()
    isDialogOpeningRef.current = false
  }

  /**
   * Stop propagation of pointer / mouse / click / keyboard events so they
   * never reach an ancestor that listens for them (e.g. the `useSortable`
   * wrapper of `RepoCard`).
   *
   * Why this is here:
   * - Radix UI renders `DropdownMenuContent` and `AlertDialogContent` inside
   *   a Portal, but React hands synthetic events up through the React tree,
   *   not the DOM tree.
   * - When a menu item is pressed or clicked, the synthetic event bubbles
   *   back up through `OverflowMenu` to whatever ancestor mounted it.
   * - The drag sensors of the board do not take such an event for a press on
   *   the card: they ask {@link mayStartDrag} first, for a mouse, a finger
   *   and a key alike. This wrapper is a second guard for the mouse, the
   *   click and the keys. It does not stop a touch, and the `pointerdown` it
   *   stops is an event no sensor of the board listens for.
   * - Stopping propagation here lets Radix's own handlers run first (they
   *   are deeper in the React tree) and then short-circuits bubbling so the
   *   ancestor never sees the event.
   *
   * Before the sensors asked, this wrapper was the only guard: dnd-kit's
   * `MouseSensor` took the mousedown of a menu item, started a drag once the
   * cursor had moved more than `activationConstraint.distance`, and the drag
   * swallowed the click. "Move to Another Board" closed the menu and did
   * nothing.
   *
   * @param event - The event that reached the wrapper around the menu.
   * @example
   * <div className="contents" onMouseDown={stopPointerBubble}>
   *   <DropdownMenu>...</DropdownMenu>
   * </div>
   */
  const stopPointerBubble = (
    event: React.PointerEvent | React.MouseEvent | React.KeyboardEvent,
  ): void => {
    event.stopPropagation()
  }

  return (
    <div
      className="contents"
      onPointerDown={stopPointerBubble}
      onMouseDown={stopPointerBubble}
      onClick={stopPointerBubble}
      onKeyDown={stopPointerBubble}
      data-testid={`overflow-menu-isolation-${cardId}`}
    >
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          className={`hover:bg-accent hover:text-accent-foreground focus:ring-ring inline-flex items-center justify-center rounded-md focus:ring-2 focus:ring-offset-2 focus:outline-none ${ICON_TRIGGER_CLASS}`}
          data-testid={`overflow-menu-trigger-${cardId}`}
        >
          <MoreHorizontal className="h-4 w-4" />
          {/* Named after the repository and its owner: a board has one such
              button per card, and two owners can each have a repository of
              the same name */}
          <span className="sr-only">
            {repoLabel ? `Open menu for ${repoLabel}` : 'Open menu'}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-56"
          data-testid="overflow-menu"
          onCloseAutoFocus={handleMenuCloseAutoFocus}
        >
          {/* Open on GitHub — a real link, not window.open: popup-blocker
                scriptlets (AdGuard's prevent-window-open and friends) neuter
                window.open and the item did nothing. Anchor navigation is
                out of their reach and gives middle-click for free. */}
          {githubUrl && (
            <DropdownMenuItem asChild data-testid={`open-github-${cardId}`}>
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                <GithubIcon className="h-4 w-4" />
                Open on GitHub
              </a>
            </DropdownMenuItem>
          )}

          {repoOwner && repoName && (
            <DropdownMenuItem asChild data-testid={`open-cockpit-${cardId}`}>
              <Link
                href={toRepositoryHref(
                  ROUTES.COCKPIT,
                  `${repoOwner}/${repoName}`,
                )}
              >
                <Gauge className="h-4 w-4" />
                Open in Project Cockpit
              </Link>
            </DropdownMenuItem>
          )}

          {/* Open Production URL */}
          {productionUrl && (
            <DropdownMenuItem asChild data-testid={`open-production-${cardId}`}>
              <a href={productionUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
                Open Production URL
              </a>
            </DropdownMenuItem>
          )}

          {/* Open Tracking dashboard */}
          {trackingUrl && (
            <DropdownMenuItem asChild data-testid={`open-tracking-${cardId}`}>
              <a href={trackingUrl} target="_blank" rel="noopener noreferrer">
                <BarChart2 className="h-4 w-4" />
                Open Tracking dashboard
              </a>
            </DropdownMenuItem>
          )}

          {/* Open Supabase dashboard */}
          {supabaseUrl && (
            <DropdownMenuItem asChild data-testid={`open-supabase-${cardId}`}>
              <a href={supabaseUrl} target="_blank" rel="noopener noreferrer">
                <Database className="h-4 w-4" />
                Open Supabase dashboard
              </a>
            </DropdownMenuItem>
          )}

          {/* Separator before actions */}
          {(githubUrl || productionUrl || trackingUrl || supabaseUrl) &&
            (onRefresh ||
              onMoveToAnotherBoard ||
              onToggleComment ||
              onRemove) && <DropdownMenuSeparator />}

          {onRefresh && (
            <DropdownMenuItem
              onClick={() => onRefresh(cardId)}
              data-testid={`refresh-from-github-${cardId}`}
            >
              <RefreshCw className="h-4 w-4" />
              Refresh from GitHub
            </DropdownMenuItem>
          )}

          {/* Move to Another Board */}
          {onMoveToAnotherBoard && (
            <DropdownMenuItem
              onClick={() => {
                isDialogOpeningRef.current = true
                onMoveToAnotherBoard(cardId)
              }}
              data-testid={`move-to-another-board-${cardId}`}
            >
              <ArrowRightLeft className="h-4 w-4" />
              Move to Another Board
            </DropdownMenuItem>
          )}

          {/* The comment of this card only. Hiding keeps its text */}
          {onToggleComment && (
            <DropdownMenuItem
              onClick={() => onToggleComment(cardId)}
              data-testid={`toggle-comment-${cardId}`}
            >
              {isCommentShown ? (
                <MessageSquareOff className="h-4 w-4" />
              ) : (
                <MessageSquare className="h-4 w-4" />
              )}
              {isCommentShown ? 'Hide Comment' : 'Show Comment'}
            </DropdownMenuItem>
          )}

          {/* The v1 plan: edit it, whatever its state, or clear it */}
          {v1Plan && (onEditV1Plan || onV1PlanAction) && (
            <>
              <DropdownMenuSeparator />
              {onEditV1Plan && (
                <DropdownMenuItem
                  onClick={() => {
                    isDialogOpeningRef.current = true
                    onEditV1Plan(cardId)
                  }}
                  disabled={isV1PlanPending}
                  data-testid={`edit-v1-plan-${cardId}`}
                >
                  <Pencil className="h-4 w-4" />
                  Edit v1 Plan
                </DropdownMenuItem>
              )}
              {onV1PlanAction && (
                <DropdownMenuItem
                  onClick={() => {
                    isDialogOpeningRef.current = true
                    // A draft too: the owner may have written it by hand
                    setPlanToClear(v1Plan)
                    setIsAskingToClear(true)
                  }}
                  disabled={isV1PlanPending}
                  data-testid={`clear-v1-plan-${cardId}`}
                >
                  <ListX className="h-4 w-4" />
                  Clear v1 Plan
                </DropdownMenuItem>
              )}
            </>
          )}

          {/* Remove from Board - Destructive, so last and on its own */}
          {onRemove && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  isDialogOpeningRef.current = true
                  setShowDeleteDialog(true)
                }}
                className="text-destructive focus:text-destructive focus:bg-destructive/10"
                data-testid={`remove-from-board-${cardId}`}
              >
                <Trash2 className="h-4 w-4" />
                Remove from Board
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Remove Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Repository from Board?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes{' '}
              <span className="text-foreground font-semibold">
                {repoOwner}/{repoName}
              </span>{' '}
              from this board. Its note, links and comment are kept: they come
              back when you add the repository to a board again. The repository
              on GitHub is not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRemove}
              // The token, not text-white: white is below AA contrast on the
              // destructive fill of the dark themes
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              data-testid={`confirm-remove-${cardId}`}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Clear v1 Plan Confirmation Dialog */}
      <AlertDialog open={isAskingToClear} onOpenChange={setIsAskingToClear}>
        <AlertDialogContent onCloseAutoFocus={handleCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear v1 Plan?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the v1 plan of{' '}
              <span className="text-foreground font-semibold">
                {repoOwner}/{repoName}
              </span>
              : its definition
              {planToClear?.approvedAt
                ? ', its steps, your approval and the done date'
                : ' and its steps'}
              . Its note, links and comment are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                // The dialog opens only after it was given a plan
                if (planToClear === null) return
                onV1PlanAction?.({ type: 'clear' }, planToClear)
              }}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              data-testid={`confirm-clear-v1-plan-${cardId}`}
            >
              Clear v1 Plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
})
