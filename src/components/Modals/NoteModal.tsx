'use client'

import { StickyNote } from 'lucide-react'
import { memo, useRef } from 'react'

import { LinkManager } from '@/components/Modals/LinkManager'
import { NoteSection } from '@/components/Modals/NoteSection'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { type ProjectLink } from '@/components/ui/editable-url-item'
import { FormError } from '@/components/ui/form-error'
import { useCardDialogFocusReturn } from '@/hooks/board/useCardDialogFocusReturn'
import { useNoteModalDraft } from '@/hooks/board/useNoteModalDraft'
import type { NoteSave } from '@/lib/actions/project-info'
import type { RepoCardId } from '@/lib/types/brands'
import type { RepoIdentifier } from '@/lib/types/domain-primitives'
import { pendingButtonLabel } from '@/lib/utils/pending-button-label'
import { isValidUrl } from '@/lib/validations'

interface NoteModalProps {
  /** Whether the modal is open */
  isOpen: boolean
  /** Callback when modal is closed */
  onClose: () => void
  /**
   * Saves note and links to Supabase and says what became of them. When they
   * were changed elsewhere, `initialNote` and `initialLinks` have to be the
   * stored ones afterwards: the next save starts from them
   */
  onSave: (
    note: string,
    links: ProjectLink[],
  ) => Promise<NoteSave | null | undefined>
  /** Card ID for a draft an older version stored under the card. */
  cardId: RepoCardId
  /** Lowercase `owner/name`. The draft is kept under this key. */
  repoKey: RepoIdentifier
  /** The signed-in account. Drafts of two accounts stay apart. */
  userId: string
  /** Initial note value from Supabase */
  initialNote: string
  /** Initial links value from Supabase */
  initialLinks: ProjectLink[]
  /**
   * When the row of the repository was written. Null when nothing is saved.
   * Decides between a draft and a note that was saved elsewhere meanwhile.
   */
  savedAt?: string | null
  /** Card title for display */
  cardTitle: string
  /**
   * Puts the keyboard focus back when the dialog has closed. Without it the
   * focus goes to the card on the board.
   */
  onReturnFocus?: () => void
}

/** What the user reads while there are two versions of the note. */
const VERSION_NEWS = {
  typed:
    'This note was changed elsewhere after you started to write. Save replaces the saved note with your text.',
  saved: 'This is the saved note. Save keeps it and drops your text.',
} as const

/**
 * Note Modal Component
 *
 * A unified modal for editing project notes and links with:
 * - Rich text editor with PlateJS (NoteSection)
 * - Links section with built-in presets + user-defined custom presets (LinkManager)
 * - Redux draft state persistence (useNoteModalDraft hook)
 * - Stays open while a save runs, and closes when the note is stored
 * - When the note was changed elsewhere meanwhile, the user chooses between the
 *   two versions, and nothing is lost until Save
 *
 * @example
 * <NoteModal
 *   isOpen={isOpen}
 *   onClose={() => setIsOpen(false)}
 *   onSave={async (note, links) => await saveProjectInfo(cardId, note, links)}
 *   cardId="abc-123"
 *   repoKey="laststance/gitbox"
 *   userId="user-1"
 *   initialNote="Current note content"
 *   initialLinks={[{ type: 'vercel', url: 'https://...' }]}
 *   cardTitle="laststance/gitbox"
 * />
 */
export const NoteModal = memo(function NoteModal({
  isOpen,
  onClose,
  onSave,
  cardId,
  repoKey,
  userId,
  initialNote,
  initialLinks,
  savedAt = null,
  cardTitle,
  onReturnFocus,
}: NoteModalProps) {
  const {
    note,
    links,
    isSaving,
    charCount,
    charCountClass,
    hasChanges,
    isFormValid,
    editorVersion,
    linksVersion,
    shownVersion,
    problem,
    draft,
    handleNoteChange,
    handleLinksChange,
    handleSave,
    handleSwapVersions,
    handleClose,
  } = useNoteModalDraft({
    cardId,
    repoKey,
    userId,
    initialNote,
    initialLinks,
    savedAt,
    isOpen,
    onSave,
    onClose,
    cardTitle,
  })
  const { handleCloseAutoFocus } = useCardDialogFocusReturn(cardId)
  const swapButtonRef = useRef<HTMLButtonElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const handleSavePress = async (): Promise<void> => {
    // The row of a wrong address is open and says what is wrong
    const wrongLinkIndex = links.findIndex(({ url }) => !isValidUrl(url).valid)
    if (wrongLinkIndex !== -1) {
      contentRef.current
        ?.querySelector<HTMLElement>(`#url-input-${wrongLinkIndex}`)
        ?.focus()
      return
    }

    const nextStep = await handleSave()
    if (nextStep === 'nothing') return
    // Save was disabled while it ran and lost the focus, to the page or to the
    // dialog around it. A user who went to Cancel or to a toast keeps it
    if (!document.activeElement?.contains(saveButtonRef.current)) return
    const nextButton = nextStep === 'choose' ? swapButtonRef : saveButtonRef
    nextButton.current?.focus()
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent
        // 720px: about 90 letters in a line of the note
        className="max-w-180"
        data-testid="note-modal"
        // Escape in the address of a link ends that edit, not the dialog. The
        // other two are fields of the editor: a link in the note, and the
        // search of the menu that / opens
        onEscapeKeyDown={(event) => {
          if (
            contentRef.current?.querySelector(
              'input[type="url"]:focus, input[data-plate-focus]:focus, input[role="combobox"]:focus',
            )
          ) {
            event.preventDefault()
          }
        }}
        onCloseAutoFocus={(event) => {
          if (!onReturnFocus) {
            handleCloseAutoFocus(event)
            return
          }
          event.preventDefault()
          onReturnFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <StickyNote className="h-5 w-5" />
            Project Note
          </DialogTitle>
          <DialogDescription>
            Add notes and links for {cardTitle}. Your draft is automatically
            saved.
          </DialogDescription>
        </DialogHeader>

        {/* On the page from the start, so a screen reader hears it change.
            sr-only while it is empty: it takes no room in the dialog */}
        <div
          role="status"
          className={shownVersion ? 'text-warning text-sm' : 'sr-only'}
        >
          {shownVersion && <p>{VERSION_NEWS[shownVersion]}</p>}
        </div>
        {shownVersion && (
          <Button
            ref={swapButtonRef}
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={handleSwapVersions}
            disabled={isSaving}
            data-testid="swap-note-versions"
          >
            {shownVersion === 'typed' ? 'Show the saved note' : 'Show my text'}
          </Button>
        )}

        {/* Nothing is typed into a note that is on its way. min-w-0: a long
            address is cut off, and does not make the dialog wider than a phone */}
        <div ref={contentRef} className="min-w-0 space-y-6" inert={isSaving}>
          <NoteSection
            key={`note-${editorVersion}`}
            hasAutoFocus={editorVersion === 0}
            isReadOnly={shownVersion === 'saved'}
            note={note}
            onNoteChange={handleNoteChange}
            charCount={charCount}
            charCountClass={charCountClass}
            draft={draft}
          />

          <LinkManager
            key={`links-${linksVersion}`}
            links={links}
            onLinksChange={handleLinksChange}
          />
        </div>

        <FormError message={problem} testId="note-problem" />

        <DialogFooter className="sm:items-center sm:justify-between">
          <div>
            {hasChanges && !draft && (
              <p className="text-muted-foreground text-xs">
                You have unsaved changes
              </p>
            )}
          </div>
          {/* Stacked below 640px, as in every other dialog */}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={handleClose}
              data-testid="cancel-button"
            >
              Cancel
            </Button>
            <Button
              ref={saveButtonRef}
              onClick={handleSavePress}
              disabled={isSaving || !isFormValid}
              data-testid="save-button"
            >
              {pendingButtonLabel(isSaving, 'Save', 'Saving…')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
})
