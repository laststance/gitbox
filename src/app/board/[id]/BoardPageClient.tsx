/**
 * Board Page Client Component
 *
 * Constitution requirements:
 * - Principle V: Security first
 * - Principle VI: TDD - Test-driven development
 *
 * User Story 4:
 * - Project Info modal integration
 * - Optimistic UI updates
 *
 * PRD 3.2:
 * - StatusList CRUD operations
 */

'use client'

import * as Sentry from '@sentry/nextjs'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useCallback, useMemo, useRef, memo } from 'react'
import { toast } from 'sonner'

import { AddRepositoryCombobox } from '@/components/Board/AddRepositoryCombobox'
import { KanbanBoard } from '@/components/Board/KanbanBoard'
import { BoardSettingsDialog } from '@/components/Boards/BoardSettingsDialog'
import { MoveToAnotherBoardDialog } from '@/components/Modals/MoveToAnotherBoardDialog'
import { NoteModal } from '@/components/Modals/NoteModal'
import { StatusListDialog } from '@/components/Modals/StatusListDialog'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { InlineEditableText } from '@/components/ui/inline-editable-text'
import {
  useBoardSettings,
  useStatusListDialog,
  useNoteModal,
  useAddRepositoryCombobox,
  useOptimisticCardAction,
  useBoardServerSync,
  useRevealLinkedCard,
} from '@/hooks/board'
import { renameBoardDirect, updateBoardSubtitle } from '@/lib/actions/board'
import type { BoardInitialData } from '@/lib/actions/board-data'
import type { CommentData, ProjectLink } from '@/lib/actions/project-info'
import {
  refreshBoardMetadata,
  refreshCardMetadata,
} from '@/lib/actions/refresh-metadata'
import { deleteRepoCard, type CreatedRepoCard } from '@/lib/actions/repo-cards'
import type { RepoCardForRedux, V1Plan } from '@/lib/models/domain'
import {
  areSameWebsites,
  findWebsiteLinks,
} from '@/lib/portfolio/find-website-url'
import {
  addRepoCards,
  applyRefreshedRepoCards,
  selectStatusLists,
  selectRepoCards,
} from '@/lib/redux/slices/boardSlice'
import {
  boardRefreshRequested,
  removeMovedRepoCard,
} from '@/lib/redux/slices/boardSyncSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import type { Board } from '@/lib/supabase/types'
import { toBoardId, type RepoCardId } from '@/lib/types/brands'
import type { FetchedBoardDetails } from '@/lib/utils/adopt-fetched-board-details'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { describeBoardRefresh } from '@/lib/utils/describe-board-refresh'
import {
  describeColumnDeletion,
  holdColumnDeletionDescription,
} from '@/lib/utils/describe-column-deletion'
import { mergeRestoredValues } from '@/lib/utils/merge-restored-values'
import {
  BOARD_NAME_MAX_LENGTH,
  BOARD_SUBTITLE_MAX_LENGTH,
} from '@/lib/validations/board'

import { BoardOptionsMenu } from './BoardOptionsMenu'
import { notifyGitHubSignInNeeded } from './notify-github-sign-in-needed'

interface BoardPageClientProps {
  /** Full board object from Supabase */
  board: Board
  /** Initial data fetched by Server Component (Phase 4) */
  initialData: BoardInitialData
}

export const BoardPageClient = memo(function BoardPageClient({
  board,
  initialData,
}: BoardPageClientProps) {
  // Extract board properties
  const boardId = toBoardId(board.id)
  const boardName = board.name

  const router = useRouter()
  const dispatch = useAppDispatch()
  const statusLists = useAppSelector(selectStatusLists)
  const repoCards = useAppSelector(selectRepoCards)

  // Name, subtitle, settings, comments, v1 plans and website links of a refetch
  // that was applied.
  // The page props do not change on a refetch, so the hooks read these.
  const [fetchedDetails, setFetchedDetails] =
    useState<FetchedBoardDetails | null>(null)
  const [fetchedDetailsBoardId, setFetchedDetailsBoardId] = useState(boardId)
  // The page moved to another board. A fetch of the one just left stays out.
  if (boardId !== fetchedDetailsBoardId) {
    setFetchedDetailsBoardId(boardId)
    setFetchedDetails(null)
  }
  const acceptFetchedDetails = useCallback(
    (details: FetchedBoardDetails): void => {
      setFetchedDetails(details)
    },
    [],
  )

  // Phase 4: Hydrate Redux store with server-fetched data, and fetch the board
  // again when a failed save leaves the store out of step with the database
  useBoardServerSync({
    boardId,
    statusLists: initialData.statusLists,
    repoCards: initialData.repoCards,
    onAppliedDetails: acceptFetchedDetails,
  })
  // A held-row link names its card. Scroll to it once this board is showing.
  useRevealLinkedCard(boardId)

  // ========================================
  // Custom Hooks for State Management
  // ========================================

  // Board Settings Dialog (3 states extracted)
  const detailsForThisBoard =
    fetchedDetails !== null && fetchedDetails.boardId === boardId
      ? fetchedDetails
      : null
  const boardSettings = useBoardSettings({
    boardId,
    boardName,
    boardSubtitle: board.subtitle,
    boardSettings: board.settings,
    fetchedDetails: detailsForThisBoard,
  })

  // StatusList Dialog (5 states extracted: 3 original + 2 delete confirmation)
  const statusListDialog = useStatusListDialog({ boardId })
  // Cancel and Delete clear the column at once. The dialog stays for its
  // 200ms exit, so the sentence is kept from the last render that had it.
  const liveColumnDeletion =
    statusListDialog.isDeleteConfirmOpen &&
    statusListDialog.pendingDeleteStatusTitle !== undefined
      ? {
          title: statusListDialog.pendingDeleteStatusTitle,
          description: describeColumnDeletion(
            statusListDialog.pendingDeleteStatusTitle,
            repoCards.filter(
              (card) =>
                card.statusId === statusListDialog.pendingDeleteStatusId,
            ).length,
            statusLists.length - 1,
          ),
        }
      : null
  const [heldColumnDeletion, setHeldColumnDeletion] = useState({
    title: '',
    description: '',
  })
  const columnDeletion = holdColumnDeletionDescription(
    statusListDialog.isDeleteConfirmOpen,
    liveColumnDeletion,
    heldColumnDeletion,
  )
  if (
    columnDeletion.held.title !== heldColumnDeletion.title ||
    columnDeletion.held.description !== heldColumnDeletion.description
  ) {
    setHeldColumnDeletion(columnDeletion.held)
  }

  // NoteModal (4 states extracted)
  const noteModal = useNoteModal({ repoCards })
  const { save: saveNoteAndLinks, initialLinks: savedLinks } = noteModal
  const saveNote = useCallback(
    async (note: string, links: ProjectLink[]) => {
      // What is saved now, as far as this page knows. A save that broke off may
      // be stored all the same
      let linksAfterSave = links
      try {
        const saved = await saveNoteAndLinks(note, links)
        // The server adds what another tab saved meanwhile
        linksAfterSave = saved?.links ?? links
        return saved
      } finally {
        // The title of the card opens the first link of the type Website
        const isSameWebsite = areSameWebsites(
          findWebsiteLinks(linksAfterSave),
          findWebsiteLinks(savedLinks),
        )
        if (!isSameWebsite) {
          dispatch(boardRefreshRequested({ boardId, invalidateInFlight: true }))
        }
      }
    },
    [saveNoteAndLinks, savedLinks, dispatch, boardId],
  )

  // AddRepositoryCombobox (2 states extracted)
  const addRepoCombobox = useAddRepositoryCombobox({ statusLists })

  // ========================================
  // Card Action Handlers (via shared optimistic hook)
  // ========================================

  const executeCardAction = useOptimisticCardAction()

  const handleRemoveFromBoard = useCallback(
    async (cardId: RepoCardId) =>
      executeCardAction(cardId, deleteRepoCard, {
        actionName: 'removeFromBoard',
        errorMessage: 'Failed to remove from board',
        successMessage: 'Repository removed',
      }),
    [executeCardAction],
  )

  const [isRefreshingBoard, setIsRefreshingBoard] = useState(false)
  const [cardRefreshCount, setCardRefreshCount] = useState(0)
  // A second click on the same card would spend another card refresh.
  // A board refresh does not start while a card refresh is still running,
  // and a card refresh does not start during the board refresh.
  const refreshingCardIds = useRef(new Set<RepoCardId>())
  const boardRefreshInFlight = useRef(false)

  const handleRefreshCard = useCallback(
    async (cardId: RepoCardId): Promise<void> => {
      if (
        boardRefreshInFlight.current ||
        refreshingCardIds.current.has(cardId)
      ) {
        return
      }
      refreshingCardIds.current.add(cardId)
      setCardRefreshCount((count) => count + 1)
      const toastId = toast.loading('Refreshing from GitHub…')
      try {
        const result = await refreshCardMetadata(cardId)
        if (!result.success && result.errorCode === 'GITHUB_SIGN_IN_NEEDED') {
          toast.dismiss(toastId)
          notifyGitHubSignInNeeded(`/board/${boardId}`)
          return
        }
        if (!result.success) {
          toast.error(result.error, { id: toastId })
          return
        }
        dispatch(applyRefreshedRepoCards([result.data]))
        toast.success('Refreshed from GitHub', { id: toastId })
      } finally {
        refreshingCardIds.current.delete(cardId)
        setCardRefreshCount((count) => count - 1)
      }
    },
    [boardId, dispatch],
  )

  const handleRefreshBoard = useCallback(async (): Promise<void> => {
    if (boardRefreshInFlight.current || refreshingCardIds.current.size > 0) {
      return
    }
    boardRefreshInFlight.current = true
    setIsRefreshingBoard(true)
    try {
      const result = await refreshBoardMetadata(boardId)
      if (!result.success) {
        toast.error(result.error)
        return
      }
      if (result.data.updated.length > 0) {
        dispatch(applyRefreshedRepoCards(result.data.updated))
      }
      const sentence = describeBoardRefresh({
        updated: result.data.updated.length,
        failed: result.data.failed.length,
        remaining: result.data.remaining,
      })
      // The token was refused, at the start or on the way
      if (
        result.data.failed.some(({ reason }) => reason === 'sign-in-needed')
      ) {
        notifyGitHubSignInNeeded(
          `/board/${boardId}`,
          result.data.updated.length > 0 ? sentence : undefined,
        )
        return
      }
      // Nothing was written and GitHub refused the cards that were asked
      if (result.data.updated.length === 0 && result.data.failed.length > 0) {
        toast.error(sentence)
        return
      }
      toast.success(sentence)
    } finally {
      boardRefreshInFlight.current = false
      setIsRefreshingBoard(false)
    }
  }, [boardId, dispatch])

  // ========================================
  // Comments, v1 plans and websites of repositories added on this page
  // ========================================

  // Comments, v1 plans and websites that repositories added on this page brought back
  // (issue #216). A later load of this page wins: a restored value is only
  // for a card the server has not sent yet.
  const [restoredComments, setRestoredComments] = useState<
    Record<string, CommentData>
  >({})
  const boardComments = useMemo(
    () => mergeRestoredValues(initialData.comments, restoredComments),
    [initialData.comments, restoredComments],
  )
  const [restoredV1Plans, setRestoredV1Plans] = useState<
    Record<string, V1Plan | null>
  >({})
  const boardV1Plans = useMemo(
    () => mergeRestoredValues(initialData.v1Plans, restoredV1Plans),
    [initialData.v1Plans, restoredV1Plans],
  )
  const [restoredWebsiteLinks, setRestoredWebsiteLinks] = useState<
    Record<string, string[]>
  >({})
  const boardWebsiteLinks = useMemo(
    () => mergeRestoredValues(initialData.websiteLinks, restoredWebsiteLinks),
    [initialData.websiteLinks, restoredWebsiteLinks],
  )
  // The dialog compares its settings prop by identity, and parses a new object
  // on every render of this page. Pass the hook's copy, which changes only
  // when a fetch or a save changed what the board shows.
  const dialogBoardSettings = useMemo(
    () => ({
      cardDisplay: boardSettings.cardDisplaySettings,
      showSubtitle: boardSettings.showSubtitle,
    }),
    [boardSettings.cardDisplaySettings, boardSettings.showSubtitle],
  )

  // ========================================
  // Move to Another Board Handler
  // ========================================

  const [moveDialogCardId, setMoveDialogCardId] = useState<RepoCardId | null>(
    null,
  )

  const handleMoveToAnotherBoard = useCallback((cardId: RepoCardId) => {
    setMoveDialogCardId(cardId)
  }, [])

  const handleMoveSuccess = useCallback(
    (cardId: RepoCardId) => {
      // Leaves the store alone when another board was opened before the
      // answer of the move arrived
      dispatch(removeMovedRepoCard(boardId, cardId))
      setMoveDialogCardId(null)
    },
    [dispatch, boardId],
  )

  // ========================================
  // Board Delete Handler
  // ========================================

  /**
   * Handle board delete success
   */
  const handleDeleteSuccess = useCallback(() => {
    router.push('/boards')
  }, [router])

  // Board Settings opens from a menu, which has left the page by the time the
  // dialog closes: the button of that menu takes the focus back
  const optionsButtonRef = useRef<HTMLButtonElement>(null)
  const returnFocusToOptions = useCallback((event: Event): void => {
    event.preventDefault()
    optionsButtonRef.current?.focus()
  }, [])

  /**
   * Copy Board Link to Clipboard
   *
   * Copies the board's own address without a query: `?card=<id>` stays in
   * the address bar after a linked card was revealed. The address opens for
   * its owner alone; the toast says so, because everyone else who follows it
   * lands on "Board not found".
   */
  const handleCopyBoardLink = useCallback(async () => {
    const boardLink = `${window.location.origin}/board/${boardId}`
    try {
      await navigator.clipboard.writeText(boardLink)
      toast.success('Link copied!', {
        description: 'Only the account that owns this board can open it.',
      })
    } catch (error) {
      Sentry.captureException(error, { tags: { action: 'copyBoardLink' } })
      toast.error('Failed to copy link', {
        description: 'Please try again.',
      })
    }
  }, [boardId])

  return (
    <>
      {/* A div, not a second <main>: the layout around this page is the
          main region of the document (BoardLayoutClient) */}
      <div className="flex h-screen flex-col">
        {/* Header */}
        {/* px-4 sm:px-6: the title begins where that of every page does
            (PAGE_FRAME_CLASS) */}
        <header className="border-border bg-background border-b px-4 py-4 sm:px-6">
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            {/* basis-64: the title shares the row with the buttons while it
                has 16rem there. Else the buttons go below it, all of them:
                without a least width a long name took their room and left
                the last one alone on a second line. min-w-0 and
                wrap-break-word on the title and the subtitle break a word
                that is wider than the block (50 characters without a space
                are allowed), which pushed the buttons off the screen.
                min-h: the header of a board that hides its subtitle is as high
                as the others. Its skeleton cannot know the setting. */}
            <div className="flex min-h-13 min-w-0 flex-1 basis-64 flex-col gap-1 max-sm:basis-full max-sm:pr-12 sm:min-h-14">
              {/* Board Title - inline editable */}
              <InlineEditableText
                value={boardSettings.displayName}
                onSave={async (newName) => {
                  const result = await renameBoardDirect(boardId, newName)
                  if (!result.success) {
                    toast.error(result.error)
                    throw new Error(result.error)
                  }
                  boardSettings.handleRenameSuccess(result.data.name)
                }}
                maxLength={BOARD_NAME_MAX_LENGTH}
                as="h1"
                className="text-foreground text-xl font-bold wrap-break-word sm:text-2xl"
                inputClassName="text-foreground text-xl font-bold sm:text-2xl"
                ariaLabel="Board title"
                data-testid="board-title"
              />
              {/* Board Subtitle - inline editable (conditionally rendered) */}
              {boardSettings.showSubtitle && (
                <InlineEditableText
                  value={boardSettings.displaySubtitle}
                  onSave={async (newSubtitle) => {
                    const result = await updateBoardSubtitle(
                      boardId,
                      newSubtitle,
                    )
                    if (!result.success) {
                      toast.error(result.error)
                      throw new Error(result.error)
                    }
                    boardSettings.handleSubtitleChange(result.data.subtitle)
                  }}
                  maxLength={BOARD_SUBTITLE_MAX_LENGTH}
                  placeholder="Add a subtitle..."
                  as="p"
                  className="text-muted-foreground text-sm wrap-break-word"
                  inputClassName="text-muted-foreground text-sm"
                  ariaLabel="Board subtitle"
                  data-testid="board-subtitle"
                />
              )}
            </div>

            {/* Board operation buttons */}
            <div className="flex shrink-0 items-center gap-2">
              {/* Add Repositories - PRD 3.1 */}
              <AddRepositoryCombobox
                boardId={boardId}
                statusId={addRepoCombobox.statusId}
                isOpen={addRepoCombobox.isOpen}
                onOpenChange={addRepoCombobox.handleOpenChange}
                focusReturnTarget={addRepoCombobox.focusReturnTarget}
                onRepositoriesAdded={(createdCards: CreatedRepoCard[]) => {
                  // Optimistic UI update: cards appear instantly without a reload.
                  const newCards: RepoCardForRedux[] = createdCards.map(
                    ({
                      comment: _comment,
                      v1Plan: _v1Plan,
                      websiteLinks: _websiteLinks,
                      ...card
                    }) => ({
                      ...card,
                      title: `${card.repoOwner}/${card.repoName}`,
                      description:
                        (card.meta as { description?: string })?.description ||
                        '',
                    }),
                  )
                  dispatch(addRepoCards(newCards))
                  // A repository added again shows the comment and the v1
                  // plan it kept (issue #216), and its title opens the
                  // website it kept
                  setRestoredComments((previous) => ({
                    ...previous,
                    ...Object.fromEntries(
                      createdCards.map((card) => [card.id, card.comment]),
                    ),
                  }))
                  setRestoredV1Plans((previous) => ({
                    ...previous,
                    ...Object.fromEntries(
                      createdCards.map((card) => [card.id, card.v1Plan]),
                    ),
                  }))
                  setRestoredWebsiteLinks((previous) => ({
                    ...previous,
                    ...Object.fromEntries(
                      createdCards.map((card) => [card.id, card.websiteLinks]),
                    ),
                  }))
                }}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={statusListDialog.openCreate}
                className="max-sm:px-2 pointer-coarse:h-11"
              >
                <Plus className="h-4 w-4" />
                Add Column
              </Button>
              {/* On a phone the two buttons fill the row, so this one stands
                  beside the title (max-sm:pr-12 above) */}
              <div className="max-sm:absolute max-sm:top-0 max-sm:right-0">
                <BoardOptionsMenu
                  triggerRef={optionsButtonRef}
                  onOpenSettings={boardSettings.open}
                  onCopyLink={(): void => {
                    void handleCopyBoardLink()
                  }}
                  onRefresh={(): void => {
                    void handleRefreshBoard()
                  }}
                  isRefreshing={isRefreshingBoard}
                  isRefreshDisabled={
                    isRefreshingBoard ||
                    cardRefreshCount > 0 ||
                    repoCards.length === 0
                  }
                />
              </div>
            </div>
          </div>
        </header>

        {/* Kanban Board - horizontal scroll enabled for 6+ columns */}
        {/* scroll-pt-24: what the keyboard scrolls to stops below the names of
            the columns, which stay at the top (56px, 80px for a name on three
            lines). data-board-scroller: measureDraggable asks where it begins */}
        <div
          className="bg-background flex-1 scroll-pt-24 overflow-x-auto overflow-y-auto"
          data-board-scroller
        >
          <KanbanBoard
            boardId={boardId}
            initialComments={boardComments}
            initialStatusLists={initialData.statusLists}
            initialRepoCards={initialData.repoCards}
            fetchedComments={detailsForThisBoard?.comments}
            initialV1Plans={boardV1Plans}
            fetchedV1Plans={detailsForThisBoard?.v1Plans}
            initialWebsiteLinks={boardWebsiteLinks}
            fetchedWebsiteLinks={detailsForThisBoard?.websiteLinks}
            cardDisplaySettings={boardSettings.cardDisplaySettings}
            onMoveToAnotherBoard={handleMoveToAnotherBoard}
            onNote={noteModal.open}
            onRefresh={(cardId): void => {
              void handleRefreshCard(cardId)
            }}
            onRemove={handleRemoveFromBoard}
            onEditStatus={statusListDialog.openEdit}
            onDeleteStatus={statusListDialog.requestDelete}
            onAddCard={addRepoCombobox.openForStatus}
            onAddColumn={statusListDialog.openCreate}
          />
        </div>
      </div>

      {/* StatusList Dialog */}
      <StatusListDialog
        isOpen={statusListDialog.isOpen}
        onClose={statusListDialog.close}
        onSave={statusListDialog.save}
        statusList={statusListDialog.selectedStatus}
        mode={statusListDialog.mode}
      />

      {/* NoteModal - Unified modal for notes + links (Issue #37) */}
      {noteModal.cardId && noteModal.repoKey && (
        <NoteModal
          isOpen={noteModal.isOpen}
          onClose={noteModal.close}
          onSave={saveNote}
          cardId={noteModal.cardId}
          repoKey={noteModal.repoKey}
          userId={board.user_id}
          initialNote={noteModal.initialNote}
          initialLinks={noteModal.initialLinks}
          savedAt={noteModal.savedAt}
          cardTitle={noteModal.cardTitle}
        />
      )}

      {/* Board Settings Dialog */}
      <BoardSettingsDialog
        isOpen={boardSettings.isOpen}
        onClose={boardSettings.close}
        boardId={boardId}
        boardName={boardSettings.displayName}
        boardSettings={dialogBoardSettings}
        boardSubtitle={boardSettings.displaySubtitle}
        onSubtitleSuccess={boardSettings.handleSubtitleChange}
        showSubtitle={boardSettings.showSubtitle}
        onShowSubtitleChange={boardSettings.handleShowSubtitleChange}
        onRenameSuccess={boardSettings.handleRenameSuccess}
        onCardDisplayChange={boardSettings.handleCardDisplayChange}
        onDeleteSuccess={handleDeleteSuccess}
        onCloseAutoFocus={returnFocusToOptions}
      />

      {/* Move to Another Board Dialog. Mounted per opening: it has no open
          prop, so each opening loads the boards afresh. */}
      {moveDialogCardId && (
        <MoveToAnotherBoardDialog
          onClose={() => setMoveDialogCardId(null)}
          cardId={moveDialogCardId}
          repoName={
            repoCards.find((c) => c.id === moveDialogCardId)?.title ?? ''
          }
          currentBoardId={boardId}
          onMoved={handleMoveSuccess}
        />
      )}

      {/* StatusList Delete Confirmation Dialog */}
      <AlertDialog
        open={statusListDialog.isDeleteConfirmOpen}
        onOpenChange={statusListDialog.setDeleteConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Column</AlertDialogTitle>
            <AlertDialogDescription>
              {columnDeletion.shown.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={statusListDialog.cancelDelete}>
              Cancel
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={statusListDialog.confirmDelete}
              aria-label={`Delete column ${columnDeletion.shown.title}`}
            >
              Delete Column
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}, areServerRenderedPropsEqual)
