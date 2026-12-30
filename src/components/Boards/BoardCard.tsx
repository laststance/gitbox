/**
 * Board Card Component
 *
 * A card displaying board information with a dropdown menu
 * for rename and delete actions.
 */

'use client'

import * as Sentry from '@sentry/nextjs'
import { MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { memo, useCallback, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { useMockPage } from '@/components/Onboarding/mock-page-context'
import { useOffPageIds } from '@/components/PageSwitches'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toggleBoardFavorite } from '@/lib/actions/board'
import type { Tables } from '@/lib/supabase/types'
import { readSaveAnswer } from '@/lib/utils/report-broken-save'

import { BoardSummaryLine } from './BoardSummaryLine'
import { DeleteBoardDialog } from './DeleteBoardDialog'
import { RenameBoardDialog } from './RenameBoardDialog'
import type { BoardSummary } from './summarize-boards'
import { useBoardDialogFocusReturn } from './useBoardDialogFocusReturn'

type Board = Tables<'board'>

interface BoardCardProps {
  /** Board data */
  board: Board
  /** What is on the board: the repositories, by column, and the last change */
  summary?: BoardSummary
  /** Callback when board is renamed (for optimistic update) */
  onRename: (boardId: string, newName: string) => void
  /** Callback when board is deleted (for optimistic update) */
  onDelete: (boardId: string) => void
  /** Callback when board favorite is toggled (for optimistic update) */
  onToggleFavorite?: (boardId: string, isFavorite: boolean) => void
}

/**
 * Board Card with actions menu
 *
 * Displays a clickable card for navigating to a board, with a dropdown menu
 * for rename and delete actions. The menu trigger is hidden on desktop until
 * hover, but always visible (with reduced opacity) on touch devices.
 *
 * @example
 * <BoardCard
 *   board={board}
 *   onRename={(id, name) => updateBoard(id, name)}
 *   onDelete={(id) => removeBoard(id)}
 * />
 */
export const BoardCard = memo(function BoardCard({
  board,
  summary,
  onRename,
  onDelete,
  onToggleFavorite,
}: BoardCardProps) {
  const isFavoritesOn = !useOffPageIds().includes('favorites')
  const mockPage = useMockPage()
  const [isRenameOpen, setIsRenameOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  // Local state for immediate optimistic visual feedback
  // Initialized from board prop, no sync needed since we removed revalidatePath
  const [localIsFavorite, setLocalIsFavorite] = useState(board.is_favorite)

  const handleRenameSuccess = useCallback(
    (newName: string) => {
      onRename(board.id, newName)
    },
    [board.id, onRename],
  )

  const { menuButtonRef, rememberSuccessor, handleCloseAutoFocus } =
    useBoardDialogFocusReturn(board.id)

  const handleDeleteSuccess = useCallback(() => {
    rememberSuccessor()
    onDelete(board.id)
  }, [board.id, onDelete, rememberSuccessor])

  const handleOpenRename = useCallback(() => {
    setIsRenameOpen(true)
  }, [])

  const handleOpenDelete = useCallback(() => {
    setIsDeleteOpen(true)
  }, [])

  const handleCloseRename = useCallback(() => {
    setIsRenameOpen(false)
  }, [])

  const handleCloseDelete = useCallback(() => {
    setIsDeleteOpen(false)
  }, [])

  const handleToggleFavorite = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()

      const newFavoriteStatus = !localIsFavorite

      // Immediate local optimistic update for visual feedback
      setLocalIsFavorite(newFavoriteStatus)
      // Also notify parent for global state sync
      onToggleFavorite?.(board.id, newFavoriteStatus)

      startTransition(async () => {
        if (mockPage) {
          // In an onboarding: no board of the user, and nothing to tell
          await mockPage.toggleBoardFavorite(board.id)
          return
        }
        const result = await readSaveAnswer(
          toggleBoardFavorite(board.id),
          'Failed to update favorite',
          'toggleBoardFavorite',
        )
        // If failed, revert optimistic update
        if (!result?.success) {
          setLocalIsFavorite(!newFavoriteStatus)
          onToggleFavorite?.(board.id, !newFavoriteStatus)
          // Without an answer the user knows already
          if (!result) return
          Sentry.captureMessage('Failed to toggle favorite', {
            level: 'error',
            tags: { action: 'toggleFavorite', boardId: board.id },
            extra: { error: result.error },
          })
          toast.error('Failed to update favorite', {
            description: result.error,
          })
        } else {
          // The action turns over what is stored. That can be another value
          // than the star showed: a request before was saved without an answer
          const isFavorite = result.isFavorite ?? newFavoriteStatus
          setLocalIsFavorite(isFavorite)
          onToggleFavorite?.(board.id, isFavorite)
          toast.success(
            isFavorite ? 'Added to favorites' : 'Removed from favorites',
            {
              description: `"${board.name}" has been ${isFavorite ? 'added to' : 'removed from'} favorites.`,
            },
          )
        }
      })
    },
    [board.id, localIsFavorite, board.name, onToggleFavorite, mockPage],
  )

  return (
    <>
      <div
        data-testid={`board-card-${board.id}`}
        className="group border-border bg-card hover:border-foreground/25 contrast-more:hover:border-foreground/60 compact:p-4 relative block h-full rounded-lg border p-6 shadow-sm transition-[border-color,box-shadow] hover:shadow-md"
      >
        {/* Board link - covers the card but not the menu */}
        <Link
          href={`/board/${board.id}`}
          data-board-link={board.id}
          className="absolute inset-0 z-0"
          aria-label={`Open board ${board.name}`}
          // The board of an onboarding does not exist
          prefetch={mockPage ? false : undefined}
        />

        {/* Top-right actions: Favorite star + Menu.
            Hidden until hover only where there is a mouse (pointer-fine):
            a touch screen never hovers, so there they stay visible. */}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
          {/* Favorite star button. The outline (`text-favorite`) is what
              has to stand out from the card: 3:1 or more on every theme.
              `hover:text-favorite` keeps the ghost Button from painting
              accent-foreground. Checked in board-card-star-contrast.test.ts.
              Without the page Favorites there is nowhere to see it. */}
          {isFavoritesOn && (
            <Button
              variant="ghost"
              size="icon"
              className={`h-8 w-8 transition-[opacity,color] ${
                localIsFavorite
                  ? 'text-favorite hover:text-favorite opacity-100'
                  : 'text-muted-foreground hover:text-favorite focus-visible:opacity-100 md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100'
              }`}
              aria-label={
                localIsFavorite
                  ? `Remove ${board.name} from favorites`
                  : `Add ${board.name} to favorites`
              }
              onClick={handleToggleFavorite}
              disabled={isPending}
            >
              <Star
                className={`h-4 w-4 transition-transform ${isPending ? 'animate-pulse' : ''} ${
                  localIsFavorite ? 'fill-favorite' : ''
                }`}
              />
            </Button>
          )}

          {/* Menu trigger */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={menuButtonRef}
                variant="ghost"
                size="icon"
                className="h-8 w-8 opacity-70 transition-opacity focus-visible:opacity-100 md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100"
                aria-label={`Open menu for ${board.name}`}
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleOpenRename}>
                <Pencil className="h-4 w-4" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleOpenDelete}
                className="text-destructive focus:text-destructive focus:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Card content. pr-16 keeps the name clear of the buttons above: a
            name of several words breaks between them. One word that is
            wider than that room stays whole and runs on under the buttons,
            as it always did (fifteen letters in a card of 228px). The inner
            box of the name may reach as far as the card's own padding
            (max-w is the room plus the 4rem of pr-16), and only a word that
            is wider than that breaks (min-w-0 and wrap-break-word). Without
            the limit a name of one long word ran out of the card, across
            the next one. */}
        <h2 className="text-foreground group-hover:text-link flex pr-16 text-xl font-semibold transition-colors">
          <span className="flex max-w-[calc(100%+4rem)] items-center gap-2">
            <span className="min-w-0 wrap-break-word">{board.name}</span>
          </span>
        </h2>

        <BoardSummaryLine summary={summary} createdAt={board.created_at} />
      </div>

      {/* Dialogs */}
      <RenameBoardDialog
        isOpen={isRenameOpen}
        onClose={handleCloseRename}
        onRenameSuccess={handleRenameSuccess}
        boardId={board.id}
        currentName={board.name}
        onCloseAutoFocus={handleCloseAutoFocus}
      />

      <DeleteBoardDialog
        isOpen={isDeleteOpen}
        onClose={handleCloseDelete}
        onDeleteSuccess={handleDeleteSuccess}
        boardId={board.id}
        boardName={board.name}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
    </>
  )
})
