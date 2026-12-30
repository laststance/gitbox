/**
 * Board Settings Dialog
 *
 * A tabbed dialog for managing board settings including:
 * - General: Rename board functionality
 * - Cards: Card display settings
 * - Danger Zone: Delete board with confirmation
 *
 * Note: Theme is now managed globally via Sidebar ThemeToggle.
 *
 * Uses useActionState for form handling with server-side validation.
 */

'use client'

import { CreditCard, Settings, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import {
  memo,
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'

import {
  COMMENT_FONT_SIZES,
  COMMENT_FONT_WEIGHTS,
} from '@/components/Board/CommentDisplay'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  deleteBoardAction,
  renameBoardAction,
  toggleBoardSubtitleVisibility,
  updateBoardSettingsAction,
  updateBoardSubtitle,
  type DeleteBoardState,
  type RenameBoardState,
  type UpdateBoardSettingsState,
} from '@/lib/actions/board'
import { NEAR_LIMIT_COUNTER_TEXT_CLASS } from '@/lib/constants/character-counter'
import {
  type CardDisplaySettings,
  type CommentTextSettings,
  DEFAULT_CARD_DISPLAY_SETTINGS,
  findCardDisplayChanges,
  parseBoardSettings,
} from '@/lib/types/board-settings'
import { pendingButtonLabel } from '@/lib/utils/pending-button-label'
import { readSaveAnswer } from '@/lib/utils/report-broken-save'
import {
  BOARD_NAME_MAX_LENGTH,
  BOARD_SUBTITLE_MAX_LENGTH,
} from '@/lib/validations/board'

interface BoardSettingsDialogProps {
  /** Whether the dialog is open */
  isOpen: boolean
  /** Callback when dialog is closed */
  onClose: () => void
  /** Board ID to configure */
  boardId: string
  /** Current board name */
  boardName: string
  /** Current board settings (from board.settings JSON column) */
  boardSettings?: unknown
  /** Current board subtitle text */
  boardSubtitle?: string | null
  /** Callback when subtitle text is saved (for optimistic update) */
  onSubtitleSuccess?: (subtitle: string) => void
  /** Whether subtitle is currently visible in header (default: true) */
  showSubtitle?: boolean
  /** Callback when subtitle visibility changes (for optimistic update) */
  onShowSubtitleChange?: (show: boolean) => void
  /** Callback when rename succeeds (for optimistic update) */
  onRenameSuccess: (newName: string) => void
  /** Callback when card display settings change */
  onCardDisplayChange?: (settings: CardDisplaySettings) => void
  /** Callback when delete succeeds (for navigation) */
  onDeleteSuccess: () => void
  /** Where the focus goes when the dialog closes (Radix `onCloseAutoFocus`) */
  onCloseAutoFocus?: (event: Event) => void
}

const initialRenameState: RenameBoardState = {}
const initialSettingsState: UpdateBoardSettingsState = {}
const initialDeleteState: DeleteBoardState = {}

/** Font size display names */
const FONT_SIZE_LABELS: Record<keyof typeof COMMENT_FONT_SIZES, string> = {
  sm: 'Small',
  base: 'Medium',
  lg: 'Large',
}

/** Font weight display names */
const FONT_WEIGHT_LABELS: Record<keyof typeof COMMENT_FONT_WEIGHTS, string> = {
  normal: 'Normal',
  medium: 'Medium',
  semibold: 'Bold',
}

/** CSS class for character counter; uses {@link NEAR_LIMIT_COUNTER_TEXT_CLASS} near the limit. */
function charCountClass(count: number, max: number): string {
  return count >= max - 10
    ? `text-sm ${NEAR_LIMIT_COUNTER_TEXT_CLASS}`
    : 'text-muted-foreground text-sm'
}

/**
 * CSS class for a toggle button in the comment-style picker.
 * The border and the tint mark the chosen option; its label keeps the text
 * color. In the theme color the label was below 4.5:1 on that tint in 12 of
 * the 14 themes (2.9:1 on Sunrise).
 * src/tests/unit/styles/selected-repository-badge-contrast.test.ts computes
 * the contrast of the text color on the tint.
 */
function toggleButtonClass(isSelected: boolean): string {
  const base =
    'rounded-md border-2 px-3 py-1.5 text-xs font-medium transition-colors'
  return isSelected
    ? `${base} border-primary bg-primary/10 text-foreground`
    : `${base} border-border hover:border-primary/50`
}

/**
 * Board Settings Dialog
 *
 * Displays a tabbed settings interface for board configuration.
 * Includes General (rename), Cards, and Danger Zone (delete) tabs.
 *
 * @example
 * <BoardSettingsDialog
 *   isOpen={isSettingsOpen}
 *   onClose={() => setIsSettingsOpen(false)}
 *   boardId="board-123"
 *   boardName="My Board"
 *   onRenameSuccess={(name) => setBoardName(name)}
 *   onCardDisplayChange={(settings) => updateCardSettings(settings)}
 *   onDeleteSuccess={() => router.push('/boards')}
 * />
 */
export const BoardSettingsDialog = memo(function BoardSettingsDialog({
  isOpen,
  onClose,
  boardId,
  boardName,
  boardSettings,
  boardSubtitle: initialBoardSubtitle = null,
  onSubtitleSuccess,
  showSubtitle: initialShowSubtitle = true,
  onShowSubtitleChange,
  onRenameSuccess,
  onCardDisplayChange,
  onDeleteSuccess,
  onCloseAutoFocus,
}: BoardSettingsDialogProps) {
  const router = useRouter()

  const nameInputRef = useRef<HTMLInputElement>(null)

  // Tab state
  const [activeTab, setActiveTab] = useState('general')

  // Delete confirmation dialog state
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)

  // Rename form state
  const [renameState, renameFormAction, isRenamePending] = useActionState(
    async (previousState: RenameBoardState, formData: FormData) =>
      (await readSaveAnswer(
        renameBoardAction(previousState, formData),
        'Failed to rename board',
        'renameBoardAction',
      )) ?? initialRenameState,
    initialRenameState,
  )
  const [name, setName] = useState(boardName)
  const [lastBoardName, setLastBoardName] = useState(boardName)

  // Sync name from props
  if (boardName !== lastBoardName) {
    setLastBoardName(boardName)
    setName(boardName)
  }

  // Card display settings state
  const [settingsState, settingsFormAction, isSettingsPending] = useActionState(
    async (previousState: UpdateBoardSettingsState, formData: FormData) =>
      (await readSaveAnswer(
        updateBoardSettingsAction(previousState, formData),
        'Failed to update settings',
        'updateBoardSettingsAction',
      )) ?? initialSettingsState,
    initialSettingsState,
  )
  const savedCardDisplay =
    parseBoardSettings(boardSettings).cardDisplay ??
    DEFAULT_CARD_DISPLAY_SETTINGS
  const [cardDisplay, setCardDisplay] =
    useState<CardDisplaySettings>(savedCardDisplay)
  const [lastBoardSettings, setLastBoardSettings] = useState(boardSettings)

  // Sync card display from props. The subtitle switch brings a new object with
  // the same card settings: choices that are not saved yet stay then.
  if (boardSettings !== lastBoardSettings) {
    setLastBoardSettings(boardSettings)
    const lastSavedCardDisplay =
      parseBoardSettings(lastBoardSettings).cardDisplay ??
      DEFAULT_CARD_DISPLAY_SETTINGS
    if (findCardDisplayChanges(lastSavedCardDisplay, savedCardDisplay)) {
      setCardDisplay(savedCardDisplay)
    }
  }

  // Only what the user changed: another tab may have saved the rest since
  const cardDisplayChanges = findCardDisplayChanges(
    savedCardDisplay,
    cardDisplay,
  )

  // Subtitle form state
  const [subtitle, setSubtitle] = useState(initialBoardSubtitle ?? '')
  const [lastBoardSubtitle, setLastBoardSubtitle] =
    useState(initialBoardSubtitle)
  const [isSavingSubtitle, setIsSavingSubtitle] = useState(false)

  // Sync subtitle from props
  if (initialBoardSubtitle !== lastBoardSubtitle) {
    setLastBoardSubtitle(initialBoardSubtitle)
    setSubtitle(initialBoardSubtitle ?? '')
  }

  // Subtitle visibility state
  const [subtitleVisible, setSubtitleVisible] = useState(initialShowSubtitle)
  const [lastShowSubtitle, setLastShowSubtitle] = useState(initialShowSubtitle)
  const [isTogglingSubtitle, setIsTogglingSubtitle] = useState(false)

  // Sync subtitle visibility from props
  if (initialShowSubtitle !== lastShowSubtitle) {
    setLastShowSubtitle(initialShowSubtitle)
    setSubtitleVisible(initialShowSubtitle)
  }

  /**
   * Save subtitle text via server action
   */
  async function handleSaveSubtitle(): Promise<void> {
    setIsSavingSubtitle(true)
    try {
      const result = await readSaveAnswer(
        updateBoardSubtitle(boardId, subtitle),
        'Failed to update subtitle',
        'updateBoardSubtitle',
      )
      if (!result) return
      if (result.success) {
        onSubtitleSuccess?.(result.data.subtitle)
        toast.success('Subtitle updated')
      } else {
        toast.error('Failed to update subtitle', {
          description: result.error,
        })
      }
    } finally {
      setIsSavingSubtitle(false)
    }
  }

  /**
   * Toggle subtitle visibility via server action
   */
  async function handleToggleSubtitleVisibility(
    checked: boolean,
  ): Promise<void> {
    setIsTogglingSubtitle(true)
    try {
      const result = await readSaveAnswer(
        toggleBoardSubtitleVisibility(boardId, checked),
        'Failed to update visibility',
        'toggleBoardSubtitleVisibility',
      )
      if (!result) return
      if (result.success) {
        setSubtitleVisible(result.data.showSubtitle)
        onShowSubtitleChange?.(result.data.showSubtitle)
        toast.success(
          checked ? 'Subtitle is now visible' : 'Subtitle is now hidden',
        )
      } else {
        toast.error('Failed to update visibility', {
          description: result.error,
        })
      }
    } finally {
      setIsTogglingSubtitle(false)
    }
  }

  // Delete form state
  const [deleteState, deleteFormAction, isDeletePending] = useActionState(
    async (previousState: DeleteBoardState, formData: FormData) =>
      (await readSaveAnswer(
        deleteBoardAction(previousState, formData),
        'Failed to delete board',
        'deleteBoardAction',
      )) ?? initialDeleteState,
    initialDeleteState,
  )

  // ========================================
  // Callback refs for effect stability
  // These refs store the latest callbacks to avoid including them in effect deps
  // This prevents infinite loops when parent re-renders with new callback refs
  // ========================================
  const onRenameSuccessRef = useRef(onRenameSuccess)
  const onCardDisplayChangeRef = useRef(onCardDisplayChange)
  const onShowSubtitleChangeRef = useRef(onShowSubtitleChange)
  const onDeleteSuccessRef = useRef(onDeleteSuccess)
  const onCloseRef = useRef(onClose)

  // Keep refs updated with latest callbacks
  useEffect(() => {
    onRenameSuccessRef.current = onRenameSuccess
    onCardDisplayChangeRef.current = onCardDisplayChange
    onShowSubtitleChangeRef.current = onShowSubtitleChange
    onDeleteSuccessRef.current = onDeleteSuccess
    onCloseRef.current = onClose
  })

  // Handle rename success
  // Uses ref to avoid callback in deps (prevents infinite loops)
  useEffect(() => {
    if (renameState.success && renameState.newName) {
      toast.success('Board renamed', {
        description: `Board renamed to "${renameState.newName}".`,
      })
      onRenameSuccessRef.current(renameState.newName)
    }
  }, [renameState.success, renameState.newName])

  // Handle card display settings success
  // Uses refs to avoid callbacks in deps (prevents infinite loops)
  useEffect(() => {
    if (settingsState.success) {
      toast.success('Card display settings updated')
      // As stored, not as chosen here: what another tab saved shows up too
      const { cardDisplay: storedCardDisplay, showSubtitle: storedVisibility } =
        settingsState.settings
      if (storedCardDisplay) {
        onCardDisplayChangeRef.current?.(storedCardDisplay)
      }
      if (storedVisibility !== undefined) {
        onShowSubtitleChangeRef.current?.(storedVisibility)
      }
      onCloseRef.current() // Close modal after successful save
    } else if (settingsState.error) {
      toast.error('Failed to update settings', {
        description: settingsState.error,
      })
    }
    // The whole answer, not its fields: a second save answers with the same
    // `success: true`, and the board and the dialog have to hear of it too
  }, [settingsState])

  // Handle delete success - navigate away
  // Uses refs to avoid callbacks in deps (prevents infinite loops)
  // FIX for GITBOX-E: Callbacks in deps caused infinite loop when parent re-rendered
  useEffect(() => {
    if (deleteState.success) {
      toast.success('Board deleted', {
        description: `"${boardName}" has been deleted.`,
      })
      onDeleteSuccessRef.current()
      onCloseRef.current()
      router.push('/boards')
    } else if (deleteState.error) {
      toast.error('Failed to delete board', {
        description: deleteState.error,
      })
    }
  }, [deleteState.success, deleteState.error, boardName, router])

  // Derive delete confirm dialog state from deleteState
  // When deletion succeeds, we navigate away so the dialog closes naturally
  // This avoids calling setState in an effect
  const shouldShowDeleteConfirm = isDeleteConfirmOpen && !deleteState.success

  /**
   * Send the changed card display settings, or close when nothing changed.
   *
   * @param formData - The form of the Cards tab: board id and changes
   */
  function handleSaveCardDisplay(formData: FormData): void {
    if (cardDisplayChanges === null) {
      onClose()
      return
    }
    settingsFormAction(formData)
  }

  /**
   * Update card display visibility toggle
   *
   * @param key - Setting key to update
   * @param value - New boolean value
   */
  function handleVisibilityChange(
    key: 'showGitHubDescription' | 'showComment',
    value: boolean,
  ): void {
    setCardDisplay((prev) => ({ ...prev, [key]: value }))
  }

  /**
   * Update comment text setting
   *
   * @param key - Text setting key (fontSize or fontWeight)
   * @param value - New setting value
   */
  function handleTextChange<K extends keyof CommentTextSettings>(
    key: K,
    value: CommentTextSettings[K],
  ): void {
    setCardDisplay((prev) => ({
      ...prev,
      commentText: { ...prev.commentText, [key]: value },
    }))
  }

  /**
   * Put the focus into the board name when the dialog opens.
   *
   * Not `autoFocus` on the field: the General panel is drawn again whenever
   * its tab is chosen, and an arrow key that reached the tab would throw the
   * focus out of the row of tabs.
   *
   * @param event - Radix' event, before it takes the first control itself
   */
  function focusNameOnOpen(event: Event): void {
    // Another tab is still open after a save: the first control is right then
    if (!nameInputRef.current) return
    event.preventDefault()
    nameInputRef.current.focus()
  }

  /**
   * Reset tab state when dialog closes
   * Uses ref to ensure stable callback (prevents unnecessary re-renders)
   */
  const handleClose = useCallback(() => {
    setActiveTab('general')
    onCloseRef.current()
  }, [])

  const charCount = name.length
  const hasRenameError =
    renameState.errors?.name && renameState.errors.name.length > 0

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleClose}>
        <DialogContent
          className="sm:max-w-140"
          onOpenAutoFocus={focusNameOnOpen}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              Board Settings
            </DialogTitle>
            <DialogDescription>
              Configure settings for &quot;{boardName}&quot;
            </DialogDescription>
          </DialogHeader>

          <Tabs
            value={activeTab}
            onValueChange={(tab) => setActiveTab(tab)}
            className="flex min-w-0 flex-col gap-4"
          >
            {/* The words alone below 640px: with their icons the three are wider
              than a phone, and Danger Zone stood alone in a second row */}
            <TabsList aria-label="Board settings">
              <TabsTrigger value="general">
                <Settings className="h-4 w-4 max-sm:hidden" />
                General
              </TabsTrigger>
              <TabsTrigger value="card-display" data-testid="tab-card-display">
                <CreditCard className="h-4 w-4 max-sm:hidden" />
                Cards
              </TabsTrigger>
              <TabsTrigger
                value="danger"
                className="data-[state=inactive]:hover:text-destructive"
              >
                <Trash2 className="h-4 w-4 max-sm:hidden" />
                Danger Zone
              </TabsTrigger>
            </TabsList>

            {/* The height of the tallest panel, Cards, so the dialog does not
                jump with the tab. A phone scrolls it, and keeps no room */}
            <div className="py-4 sm:min-h-137">
              {/* General Tab: Rename */}
              <TabsContent value="general">
                <h3 className="mb-4 text-sm font-semibold">Rename Board</h3>
                <form action={renameFormAction} className="space-y-4">
                  <input type="hidden" name="boardId" value={boardId} />

                  <div className="space-y-2">
                    <Input
                      ref={nameInputRef}
                      name="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Board name"
                      maxLength={BOARD_NAME_MAX_LENGTH}
                      aria-invalid={hasRenameError}
                      aria-describedby={
                        hasRenameError ? 'name-error' : 'name-char-count'
                      }
                      autoComplete="off"
                      data-1p-ignore
                      data-lpignore="true"
                      data-form-type="other"
                    />

                    <div className="flex items-center justify-between">
                      {hasRenameError ? (
                        <FormError
                          id="name-error"
                          message={renameState.errors?.name?.[0]}
                        />
                      ) : (
                        <span />
                      )}
                      <p
                        id="name-char-count"
                        className={charCountClass(
                          charCount,
                          BOARD_NAME_MAX_LENGTH,
                        )}
                      >
                        {charCount}/{BOARD_NAME_MAX_LENGTH}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isRenamePending || name.trim() === ''}
                    aria-label={`Rename board to ${name}`}
                  >
                    {pendingButtonLabel(isRenamePending, 'Rename', 'Renaming…')}
                  </Button>
                </form>

                {/* Subtitle Edit Section */}
                <div className="mt-8">
                  <h3 className="mb-4 text-sm font-semibold">Board Subtitle</h3>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Input
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        placeholder="Add a subtitle..."
                        maxLength={BOARD_SUBTITLE_MAX_LENGTH}
                        aria-describedby="subtitle-char-count"
                        autoComplete="off"
                        data-1p-ignore
                        data-lpignore="true"
                        data-form-type="other"
                        data-testid="subtitle-input"
                      />
                      <div className="flex items-center justify-between">
                        <span />
                        <p
                          id="subtitle-char-count"
                          className={charCountClass(
                            subtitle.length,
                            BOARD_SUBTITLE_MAX_LENGTH,
                          )}
                        >
                          {subtitle.length}/{BOARD_SUBTITLE_MAX_LENGTH}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSavingSubtitle}
                      onClick={handleSaveSubtitle}
                      data-testid="save-subtitle"
                    >
                      {isSavingSubtitle ? 'Saving…' : 'Save Subtitle'}
                    </Button>
                  </div>
                </div>

                {/* Subtitle Visibility Toggle */}
                <div className="mt-6">
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div className="space-y-0.5">
                      <Label
                        htmlFor="show-subtitle"
                        className="text-sm font-medium"
                      >
                        Show Subtitle
                      </Label>
                      <p className="text-muted-foreground text-xs">
                        Display subtitle below board name in the header
                      </p>
                    </div>
                    <Switch
                      id="show-subtitle"
                      checked={subtitleVisible}
                      onCheckedChange={handleToggleSubtitleVisibility}
                      disabled={isTogglingSubtitle}
                      data-testid="toggle-show-subtitle"
                    />
                  </div>
                </div>
              </TabsContent>

              {/* Card Display Tab: Visibility & Style Settings */}
              <TabsContent
                value="card-display"
                className="space-y-6"
                data-testid="panel-card-display"
              >
                <div>
                  <p className="text-muted-foreground mb-4 text-sm">
                    Customize how cards appear on this board. Control which
                    elements are visible and how comments are styled.
                  </p>
                </div>

                {/* Visibility Toggles */}
                <div className="space-y-4">
                  {/* h3 under the dialog's h2, as in the other panels: the
                      size comes from the class, not from the level */}
                  <h3 className="text-sm font-semibold">Card Visibility</h3>

                  {/* Show GitHub Description */}
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div className="space-y-0.5">
                      <Label
                        htmlFor="show-description"
                        className="text-sm font-medium"
                      >
                        GitHub Description
                      </Label>
                      <p className="text-muted-foreground text-xs">
                        Display repository description on cards
                      </p>
                    </div>
                    <Switch
                      id="show-description"
                      checked={cardDisplay.showGitHubDescription}
                      onCheckedChange={(checked: boolean) =>
                        handleVisibilityChange('showGitHubDescription', checked)
                      }
                      data-testid="toggle-github-description"
                    />
                  </div>

                  {/* Show Comment */}
                  <div className="flex items-center justify-between rounded-lg border p-4">
                    <div className="space-y-0.5">
                      <Label
                        htmlFor="show-comment"
                        className="text-sm font-medium"
                      >
                        Inline Comment
                      </Label>
                      <p className="text-muted-foreground text-xs">
                        Display comment section on cards
                      </p>
                    </div>
                    <Switch
                      id="show-comment"
                      checked={cardDisplay.showComment}
                      onCheckedChange={(checked: boolean) =>
                        handleVisibilityChange('showComment', checked)
                      }
                      data-testid="toggle-comment"
                    />
                  </div>
                </div>

                {/* Comment Text Options (only show when comments are enabled) */}
                {cardDisplay.showComment && (
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold">Comment Text</h3>

                    {/* Font Size */}
                    <div className="space-y-2">
                      <Label className="text-muted-foreground text-xs">
                        Font Size
                      </Label>
                      <div className="flex flex-wrap gap-2">
                        {(
                          Object.keys(
                            COMMENT_FONT_SIZES,
                          ) as (keyof typeof COMMENT_FONT_SIZES)[]
                        ).map((size) => {
                          const isSelected =
                            cardDisplay.commentText.fontSize === size
                          return (
                            <button
                              key={size}
                              type="button"
                              onClick={() => handleTextChange('fontSize', size)}
                              className={toggleButtonClass(isSelected)}
                              aria-pressed={isSelected}
                              data-testid={`font-size-${size}`}
                            >
                              {FONT_SIZE_LABELS[size]}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Font Weight */}
                    <div className="space-y-2">
                      <Label className="text-muted-foreground text-xs">
                        Font Weight
                      </Label>
                      <div className="flex flex-wrap gap-2">
                        {(
                          Object.keys(
                            COMMENT_FONT_WEIGHTS,
                          ) as (keyof typeof COMMENT_FONT_WEIGHTS)[]
                        ).map((weight) => {
                          const isSelected =
                            cardDisplay.commentText.fontWeight === weight
                          return (
                            <button
                              key={weight}
                              type="button"
                              onClick={() =>
                                handleTextChange('fontWeight', weight)
                              }
                              className={toggleButtonClass(isSelected)}
                              aria-pressed={isSelected}
                              data-testid={`font-weight-${weight}`}
                            >
                              {FONT_WEIGHT_LABELS[weight]}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Save Settings Form */}
                <form action={handleSaveCardDisplay} className="pt-2">
                  <input type="hidden" name="boardId" value={boardId} />
                  <input
                    type="hidden"
                    name="settings"
                    value={JSON.stringify({
                      cardDisplay: cardDisplayChanges ?? {},
                    })}
                  />
                  <Button
                    type="submit"
                    disabled={isSettingsPending}
                    data-testid="save-card-display-settings"
                  >
                    {isSettingsPending ? 'Saving…' : 'Save Settings'}
                  </Button>
                </form>
              </TabsContent>

              {/* Danger Zone Tab: Delete */}
              <TabsContent value="danger" className="space-y-4">
                <div className="border-destructive/30 bg-destructive/5 rounded-lg border p-4">
                  <h3 className="text-destructive mb-2 text-sm font-semibold">
                    Delete Board
                  </h3>
                  <p className="text-muted-foreground mb-4 text-sm">
                    Once you delete this board, there is no going back. All
                    columns and cards will be permanently removed. The notes,
                    links and comments of its repositories are kept for when you
                    add them again.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setIsDeleteConfirmOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Board
                  </Button>
                </div>
              </TabsContent>
            </div>
          </Tabs>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isRenamePending || isSettingsPending || isDeletePending}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={shouldShowDeleteConfirm}
        onOpenChange={setIsDeleteConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Board</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{boardName}&quot;? This
              action cannot be undone. All columns and cards will be permanently
              removed. The notes, links and comments of its repositories are
              kept for when you add them again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletePending}>
              Cancel
            </AlertDialogCancel>
            <form action={deleteFormAction}>
              <input type="hidden" name="boardId" value={boardId} />
              <Button
                type="submit"
                variant="destructive"
                disabled={isDeletePending}
                aria-label={`Delete board ${boardName}`}
              >
                {pendingButtonLabel(
                  isDeletePending,
                  'Delete Board',
                  'Deleting…',
                )}
              </Button>
            </form>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
})
