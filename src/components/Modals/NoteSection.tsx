'use client'

import { memo } from 'react'

import { PlateEditor } from '@/components/editor/PlateEditor'
import { NoteEditorResizeHandle } from '@/components/Modals/NoteEditorResizeHandle'
import { NOTE_MAX_LENGTH } from '@/hooks/board/useNoteModalDraft'
import { useViewportHeight } from '@/hooks/use-viewport-height'
import { clampNoteEditorHeight } from '@/lib/constants/note-editor'
import { selectNoteEditorHeight } from '@/lib/redux/slices/settingsSlice'
import { useAppSelector } from '@/lib/redux/store'

interface NoteSectionProps {
  /** Current note content (JSON string in Slate format) */
  note: string
  /** Callback when note content changes */
  onNoteChange: (value: string) => void
  /** Current character count */
  charCount: number
  /** CSS class for character count display */
  charCountClass: string
  /** Draft metadata for timestamp display (null if no draft exists) */
  draft: { lastModified: number } | null
  /** `false` when the text was swapped by a button, which keeps the focus */
  hasAutoFocus?: boolean
  /** The note is only looked at, beside a text of the user */
  isReadOnly?: boolean
}

/**
 * Note editing section within NoteModal.
 *
 * The editor is there at once, for an empty note too, and has the keyboard
 * focus: whoever presses Note wants to write or read one. Its bottom edge
 * drags to resize; the height is remembered for every repository.
 *
 * @example
 * <NoteSection
 *   note={note}
 *   onNoteChange={handleNoteChange}
 *   charCount={150}
 *   charCountClass="text-sm text-right text-muted-foreground"
 *   draft={{ lastModified: Date.now() }}
 * />
 */
export const NoteSection = memo(function NoteSection({
  note,
  onNoteChange,
  charCount,
  charCountClass,
  draft,
  hasAutoFocus = true,
  isReadOnly = false,
}: NoteSectionProps) {
  const storedHeight = useAppSelector(selectNoteEditorHeight)

  const viewportPx = useViewportHeight()
  // A height dragged on a taller window is clamped to this one at render,
  // though the stored value itself is left untouched
  const heightPx = clampNoteEditorHeight(storedHeight, viewportPx)

  return (
    <div className="space-y-2">
      {/* The editor is no form field a label could name */}
      <p className="text-sm leading-none font-medium">Note</p>
      <div className="relative">
        <PlateEditor
          initialValue={note}
          onChange={onNoteChange}
          placeholder="Type / for commands, or start writing..."
          minHeight={`${heightPx}px`}
          maxHeight={`${heightPx}px`}
          data-testid="note-editor"
          autoFocus={hasAutoFocus}
          readOnly={isReadOnly}
        />
        <NoteEditorResizeHandle height={heightPx} />
      </div>
      <div className="flex items-center justify-between">
        <div>
          {draft && (
            <p className="text-muted-foreground text-xs">
              Draft saved {new Date(draft.lastModified).toLocaleTimeString()}
            </p>
          )}
        </div>
        <p
          id="note-char-count"
          data-testid="char-count"
          className={charCountClass}
        >
          {charCount.toLocaleString()} / {NOTE_MAX_LENGTH.toLocaleString()}
        </p>
      </div>
    </div>
  )
})
