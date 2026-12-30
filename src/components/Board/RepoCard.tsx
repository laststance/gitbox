'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Calendar, ListPlus, Paperclip, StickyNote } from 'lucide-react'
import type React from 'react'
import { Activity, memo, useCallback, useState } from 'react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { CommentData } from '@/lib/actions/project-info'
import type { V1Plan, V1PlanAction } from '@/lib/models/domain'
import type { CommentColor } from '@/lib/supabase/types'
import type { CommentTextSettings } from '@/lib/types/board-settings'
import type { RepoCardId, StatusListId } from '@/lib/types/brands'
import type { CardPriority } from '@/lib/types/domain-primitives'
import { showCommentAfterPress } from '@/lib/utils/show-comment-after-press'

import { CARD_ACTION_CLASS, CARD_ACTION_ICON_CLASS } from './card-action-class'
import { type CommentSaveOptions } from './CommentInlineEdit'
import { CommentSection } from './CommentSection'
import { OverflowMenu } from './OverflowMenu'
import { RepoCardTitle } from './RepoCardTitle'
import { V1Block } from './V1Block'

interface RepoCardData {
  id: RepoCardId
  title: string
  description?: string
  priority?: CardPriority
  assignee?: {
    name: string
    avatar: string
  }
  tags?: string[]
  dueDate?: string
  attachments?: number
  /** @deprecated Use comment prop instead */
  comments?: number
  statusId: StatusListId
  /** GitHub repository owner */
  repoOwner?: string
  /** GitHub repository name */
  repoName?: string
}

interface RepoCardProps {
  card: RepoCardData
  /** Comment data (text + border color) from projectinfo */
  commentData?: CommentData
  /** Text style settings for comment display (font size/weight from board settings) */
  commentText?: CommentTextSettings
  /**
   * The board setting Inline Comment: whether to show the comment section,
   * unless the card chose for itself (`commentData.showComment`)
   */
  showComment?: boolean
  /** The board setting GitHub Description: whether to show the description */
  showDescription?: boolean
  /**
   * Callback when "Hide Comment" or "Show Comment" is chosen, with what to
   * store: `null` follows the board. Without it the menu offers neither
   */
  onCommentVisibilityChange?: (
    id: RepoCardId,
    showComment: boolean | null,
  ) => void
  /** Callback when card is moved to another board */
  onMoveToBoard?: (id: RepoCardId) => void
  /** Callback when Note button is clicked (opens unified NoteModal with notes + links) */
  onNote?: (id: RepoCardId) => void
  /** Read this card's repository from GitHub and rewrite its snapshot. */
  onRefresh?: (id: RepoCardId) => void
  /** Callback when repository is removed from board */
  onRemove?: (id: RepoCardId) => void
  /** Callback when comment area is clicked (for editing) - deprecated, editing is now built-in */
  onCommentClick?: (id: RepoCardId) => void
  /**
   * Callback when comment is updated (for optimistic updates in parent).
   * Resolves whether the server stored it.
   */
  onCommentChange?: (id: RepoCardId, newComment: string) => Promise<boolean>
  /** Callback when comment color is changed */
  onCommentColorChange?: (id: RepoCardId, color: CommentColor) => void
  /** Callback when comment is deleted */
  onCommentDelete?: (id: RepoCardId) => void
  /** V1 plan of the repository. Without one the card shows no v1 block */
  v1Plan?: V1Plan | null
  /** A change of the v1 plan is on its way: its controls wait */
  isV1PlanPending?: boolean
  /**
   * Callback when the v1 plan is changed on the card. `shownPlan` is the plan
   * the Clear v1 Plan question was about
   */
  onV1PlanAction?: (
    id: RepoCardId,
    action: V1PlanAction,
    shownPlan?: V1Plan,
  ) => void
  /**
   * Callback when "Add v1 Plan" or "Edit v1 Plan" is pressed, on the card or
   * in its menu. Without it the card offers neither
   */
  onEditV1Plan?: (id: RepoCardId) => void
  /** Where the title leads. Without it the title is no link */
  titleUrl?: string
  /** Callback when "Set Website" is chosen. Without it the menu offers none */
  onSetWebsite?: (id: RepoCardId) => void
}

/**
 * Repository Card Component
 *
 * A draggable card representing a GitHub repository in the Kanban board.
 * - Displays repository info (title, description, tags, assignee, metadata).
 *   The title leads to the website of the repository
 * - Shows what is left until v1 when the repository has a v1 plan, and offers
 *   "Add v1 Plan" when it has none
 * - Drag-and-drop support via @dnd-kit/sortable
 * - Keyboard navigation for accessibility
 * - Overflow menu for card actions
 */
/** What {@link useSortable} gives a card. Absent until the page has mounted. */
type CardDrag = ReturnType<typeof useSortable>

/**
 * The card as it looks, with drag behavior only when `sortable` is passed.
 *
 * The drag id is a process-wide counter inside dnd-kit. Rendering it on the
 * server makes the next request's id differ from the browser's, and hydration
 * throws the board away. {@link RestingRepoCard} leaves it out. Called by
 * {@link RepoCard} once the page has mounted.
 */
const RepoCardView = memo(function RepoCardView({
  card,
  commentData,
  commentText,
  showComment = true,
  showDescription = true,
  onCommentVisibilityChange,
  onMoveToBoard,
  onNote,
  onRefresh,
  onRemove,
  onCommentClick,
  onCommentChange,
  onCommentColorChange,
  onCommentDelete,
  v1Plan,
  isV1PlanPending = false,
  onV1PlanAction,
  onEditV1Plan,
  titleUrl,
  onSetWebsite,
  sortable,
}: RepoCardProps & { sortable?: CardDrag }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [isEditingComment, setIsEditingComment] = useState(false)
  // The card's own choice, else the board setting Inline Comment
  const isCommentShown = commentData?.showComment ?? showComment

  /**
   * Handle menu open state changes from OverflowMenu dropdown.
   * Wraps setState to comply with no-set-state-prop-drilling rule.
   *
   * @param open - Whether the menu should be open
   */
  const handleMenuOpenChange = (open: boolean): void => {
    setMenuOpen(open)
  }

  /**
   * Handle click on comment area to start editing
   */
  const handleCommentClick = useCallback(() => {
    setIsEditingComment(true)
    onCommentClick?.(card.id)
  }, [card.id, onCommentClick])

  /**
   * Handle saving the comment
   *
   * @param newComment - The new comment value
   * @param options - Save options including whether to close edit mode
   */
  const handleCommentSave = useCallback(
    async (newComment: string, options: CommentSaveOptions) => {
      // Optimistic update - notify parent immediately
      const storing = onCommentChange?.(card.id, newComment)
      // Only close edit mode if explicitly requested (manual save)
      // Auto-save keeps edit mode open so user can continue typing
      if (options.closeOnSave) {
        setIsEditingComment(false)
      }
      return (await storing) ?? false
    },
    [card.id, onCommentChange],
  )

  /**
   * Handle cancelling comment edit
   */
  const handleCommentCancel = useCallback(() => {
    setIsEditingComment(false)
  }, [])

  /**
   * Handle color change from CommentActionsMenu
   */
  const handleColorChange = useCallback(
    (color: CommentColor) => {
      onCommentColorChange?.(card.id, color)
    },
    [card.id, onCommentColorChange],
  )

  /**
   * Handle delete from CommentActionsMenu (clears comment text only)
   */
  const handleCommentDelete = useCallback(() => {
    onCommentDelete?.(card.id)
  }, [card.id, onCommentDelete])

  /** Hide Comment or Show Comment was chosen in the menu */
  const handleToggleComment = useCallback(() => {
    onCommentVisibilityChange?.(
      card.id,
      showCommentAfterPress(isCommentShown, showComment),
    )
  }, [card.id, isCommentShown, showComment, onCommentVisibilityChange])

  /**
   * Hand a press on the v1 block, or Clear v1 Plan of the menu, to the board.
   * The menu adds the plan its question showed; the block sends the action only
   */
  const handleV1PlanAction = useCallback(
    (...press: [action: V1PlanAction, shownPlan?: V1Plan]) => {
      onV1PlanAction?.(card.id, ...press)
    },
    [card.id, onV1PlanAction],
  )

  /** Open the v1 plan dialog for this card */
  const handleEditV1Plan = useCallback(() => {
    onEditV1Plan?.(card.id)
  }, [card.id, onEditV1Plan])

  const style: React.CSSProperties | undefined = sortable
    ? {
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
        opacity: sortable.isDragging ? 0.5 : 1,
      }
    : undefined

  /**
   * Keyboard navigation handler
   * Requirements: Full keyboard navigation support
   *
   * Defensive guard: only react to keys that originated on the Card itself.
   * Without this, keystrokes from descendants rendered via Portal (e.g. the
   * `OverflowMenu` `DropdownMenuItem`s) would bubble through the React tree
   * and accidentally open the Note modal when the user pressed Enter on a
   * focused menu item.
   *
   * @param e - KeyboardEvent
   */
  const handleKeyDown = (e: React.KeyboardEvent): void => {
    // Ignore events forwarded from a portal child (menu item, dialog, etc.)
    // so the card's shortcuts never fire while a child has focus.
    if (e.target !== e.currentTarget) return

    // Enter: Open NoteModal (unified notes + links)
    if (e.key === 'Enter' && onNote) {
      e.preventDefault()
      onNote(card.id)
    }

    // . (period): Toggle overflow menu
    if (e.key === '.' || e.key === 'Period') {
      e.preventDefault()
      setMenuOpen((prev) => !prev)
    }

    // Escape: Close overflow menu
    if (e.key === 'Escape' && menuOpen) {
      e.preventDefault()
      setMenuOpen(false)
    }
  }

  return (
    <div
      ref={sortable?.setNodeRef}
      style={style}
      data-testid={`repo-card-${card.id}`}
      {...sortable?.attributes}
      {...sortable?.listeners}
      // dnd-kit puts this handle in the tab order (tabIndex 0).
      // The card inside is already a stop: Enter opens the note, "." opens
      // the menu, and the focus ring is drawn there. A second stop made Tab
      // land twice on every card. Space still lifts the card, because that
      // key bubbles from the card to these listeners.
      tabIndex={sortable ? -1 : undefined}
      className={sortable ? 'cursor-grab active:cursor-grabbing' : undefined}
    >
      <Card
        className="bg-card focus-within:ring-ring border transition-shadow duration-200 focus-within:ring-2 hover:shadow-md focus-visible:outline-hidden dark:hover:shadow-lg"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        // Read by card-focus-target.ts: where the focus goes around this card
        data-repo-card-id={card.id}
      >
        <CardContent className="compact:p-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <RepoCardTitle
              title={card.title}
              repoOwner={card.repoOwner}
              repoName={card.repoName}
              href={titleUrl}
              className="flex-1"
            />
            {/* The button is 36px and its three dots are 16px in the middle
                of it. Pulled out by the 10px between the two, the dots end
                where the text of the card ends and stand on its first line,
                and the button adds nothing to the height of the title. */}
            <div className="-mt-2.5 -mr-2.5 shrink-0">
              <OverflowMenu
                cardId={card.id}
                repoOwner={card.repoOwner}
                repoName={card.repoName}
                onMoveToAnotherBoard={
                  onMoveToBoard ? (): void => onMoveToBoard(card.id) : undefined
                }
                onRefresh={onRefresh}
                onSetWebsite={onSetWebsite}
                isCommentShown={isCommentShown}
                onToggleComment={
                  onCommentVisibilityChange && handleToggleComment
                }
                onRemove={onRemove}
                v1Plan={v1Plan}
                isV1PlanPending={isV1PlanPending}
                onEditV1Plan={onEditV1Plan}
                onV1PlanAction={onV1PlanAction && handleV1PlanAction}
                open={menuOpen}
                onOpenChange={handleMenuOpenChange}
              />
            </div>
          </div>

          {showDescription && card.description && (
            <p className="text-muted-foreground compact:mt-1 compact:line-clamp-1 mt-2 line-clamp-2 text-sm leading-5">
              {card.description}
            </p>
          )}

          <div className="compact:mt-2 compact:space-y-2 mt-3 space-y-3">
            {card.tags && card.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {card.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}

            {/* What is left until v1, only for a repository with a plan */}
            {v1Plan && (
              <V1Block
                repository={card.title}
                plan={v1Plan}
                isPending={isV1PlanPending}
                onAction={handleV1PlanAction}
                onEdit={onEditV1Plan && handleEditV1Plan}
              />
            )}

            <div className="flex items-end justify-between gap-2">
              {/* flex-wrap: a comment, or its editor, takes a line of its own
                  above the buttons. A card without one has the button
                  "Comment" in the row instead (CommentSection). */}
              <div className="compact:gap-y-1 flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
                {/* Hidden and not taken off the page: the editor may hold a
                    text that is not saved */}
                <Activity mode={isCommentShown ? 'visible' : 'hidden'}>
                  <CommentSection
                    comment={commentData?.comment}
                    color={commentData?.color}
                    isEditing={isEditingComment}
                    onStartEdit={handleCommentClick}
                    onSave={handleCommentSave}
                    onCancel={handleCommentCancel}
                    onColorChange={handleColorChange}
                    onDelete={handleCommentDelete}
                    style={commentText}
                  />
                </Activity>
                {card.dueDate && (
                  <div className="text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-4 w-4" />
                    <span className="text-xs font-medium">
                      {new Date(card.dueDate).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                )}
                {card.attachments && (
                  <div className="text-muted-foreground flex items-center gap-1">
                    <Paperclip className="h-4 w-4" />
                    <span className="text-xs font-medium">
                      {card.attachments}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onNote?.(card.id)}
                  className={CARD_ACTION_CLASS}
                  aria-label="Open note"
                >
                  <StickyNote className={CARD_ACTION_ICON_CLASS} aria-hidden />
                  <span>Note</span>
                </button>
                {!v1Plan && onEditV1Plan && (
                  <button
                    type="button"
                    onClick={() => onEditV1Plan(card.id)}
                    className={CARD_ACTION_CLASS}
                    // The three buttons of the row name what they lead to,
                    // and fit side by side on the narrowest card
                    aria-label="Add v1 Plan"
                  >
                    <ListPlus className={CARD_ACTION_ICON_CLASS} aria-hidden />
                    <span>v1 Plan</span>
                  </button>
                )}
              </div>

              {card.assignee && (
                <Avatar className="ring-background h-7 w-7 ring-2">
                  <AvatarImage src={card.assignee.avatar} />
                  <AvatarFallback className="text-xs" data-testid="repo-owner">
                    {card.assignee.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
})

RepoCardView.displayName = 'RepoCardView'

/**
 * A repository card that can be dragged.
 *
 * Exists so the mounted board can move cards. Called by {@link StatusColumn}
 * after the page has mounted. Before that, {@link RestingRepoCard} is shown:
 * dnd-kit's description id would not match the server's.
 */
export const RepoCard = memo(function RepoCard(props: RepoCardProps) {
  const sortable = useSortable({
    id: props.card.id,
    // dnd-kit makes it a button, and a screen reader may not offer what stands
    // in one: the title, the menu, Comment, Note
    attributes: { role: 'group' },
  })
  return <RepoCardView {...props} sortable={sortable} />
})

RepoCard.displayName = 'RepoCard'

/**
 * The same card, before drag-and-drop is attached.
 *
 * Shown by {@link StatusColumn} on the server and the first client render.
 * The title, the comment and the menu are already there. Dragging starts
 * once {@link RepoCard} takes its place.
 */
export const RestingRepoCard = memo(function RestingRepoCard(
  props: RepoCardProps,
) {
  return <RepoCardView {...props} />
})

RestingRepoCard.displayName = 'RestingRepoCard'
