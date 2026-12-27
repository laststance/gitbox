'use client'

import debounce from 'lodash/debounce.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { type ProjectLink } from '@/components/ui/editable-url-item'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import { startedOnOwnElement } from '@/lib/utils/started-on-own-element'
import { isValidUrl } from '@/lib/validations'

/**
 * The one toast "Link deleted" with "Undo". A second deletion takes its place,
 * and {@link LinkManager} takes it away with the dialog.
 */
export const LINK_DELETED_TOAST_ID = 'link-deleted'

interface UseEditableUrlParams {
  /** The link data. Its address is the typed one while the row is edited */
  link: ProjectLink
  /** Called for each key: the list always holds what is typed */
  onUrlChange: (url: string) => void
  /** Callback when delete is clicked */
  onDelete: () => void
  /** Callback for undo delete (enables undo toast) */
  onUndoDelete?: () => void
  /** Auto-enter edit mode (for newly added items) */
  autoEdit?: boolean
}

interface UseEditableUrlReturn {
  /** Whether currently in edit mode */
  isEditing: boolean
  /** What is wrong with the address. Appears 300 ms after the last key */
  error: string | null
  /** Whether the address can be saved as it is now */
  isAddressValid: boolean
  /** Whether to show save success animation */
  showSaveSuccess: boolean
  /** Accessibility announcement text */
  announcement: string
  /** Ref for the URL input element */
  inputRef: React.RefObject<HTMLInputElement | null>
  /** Ref for the pen/edit button */
  penButtonRef: React.RefObject<HTMLButtonElement | null>
  /** Handle input value change */
  handleInputChange: (value: string) => void
  /** Ends the edit (Save URL) */
  handleSave: () => void
  /** Handle edit start (pen icon click) */
  handleEditStart: () => void
  /** Handle keyboard events on input */
  handleKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  /** Ends the edit when the focus leaves the row */
  handleRowBlur: (e: React.FocusEvent<HTMLElement>) => void
  /** Keeps the focus in the field while a button of the row is pressed */
  handleRowMouseDown: (e: React.MouseEvent<HTMLElement>) => void
  /** Handle delete action */
  handleDelete: () => void
}

/**
 * Hook for managing editable URL item state and behavior.
 *
 * Encapsulates the editing lifecycle: validation, focus coordination and
 * accessibility announcements. Called by {@link EditableUrlItem}.
 *
 * The row keeps no copy of the typed address. Each key goes to the list, so
 * Save and the draft have the address however the user leaves the row. Ending
 * the edit only changes what the row shows. An address that is not valid keeps
 * its row open. Escape puts the address back that was there before the edit.
 *
 * @param params - Hook configuration matching EditableUrlItem's behavioral props
 * @returns State and handlers for rendering the editable URL item
 *
 * @example
 * const url = useEditableUrl({
 *   link: { type: 'vercel', url: 'https://example.com' },
 *   onUrlChange: (url) => updateLink(index, url),
 *   onDelete: () => removeLink(index),
 *   autoEdit: false,
 * })
 *
 * // Use url.isEditing to toggle between edit/display modes
 */
export function useEditableUrl({
  link,
  onUrlChange,
  onDelete,
  onUndoDelete,
  autoEdit = false,
}: UseEditableUrlParams): UseEditableUrlReturn {
  const { valid: isAddressValid, error: reason = null } = isValidUrl(link.url)

  // ----------------------------------------
  // State
  // ----------------------------------------
  // A draft can hold an address that is not valid: it is corrected in the field
  const [isEditing, setIsEditing] = useState(autoEdit || !isAddressValid)
  const [addressBeforeEdit, setAddressBeforeEdit] = useState(link.url)
  const [isReasonShown, setIsReasonShown] = useState(!isAddressValid)
  const [showSaveSuccess, setShowSaveSuccess] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  // Not for a wrong address of a draft or of "Undo": the user is elsewhere
  const isFocusWantedRef = useRef(autoEdit)
  const isMountedRef = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const penButtonRef = useRef<HTMLButtonElement>(null)
  const successTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ----------------------------------------
  // The reason waits until the user stops typing
  // ----------------------------------------
  const showReasonSoon = useMemo(
    () => debounce(() => setIsReasonShown(true), 300),
    [],
  )

  // ----------------------------------------
  // Cleanup on unmount
  // ----------------------------------------
  useEffect(() => {
    isMountedRef.current = true
    return (): void => {
      isMountedRef.current = false
      showReasonSoon.cancel()
      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current)
      }
    }
  }, [showReasonSoon])

  // ----------------------------------------
  // Imperative focus management
  // ----------------------------------------
  useEffect(() => {
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- Imperative DOM focus requires effect
    if (isEditing && isFocusWantedRef.current && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // ----------------------------------------
  // Announce mode changes for screen readers
  // ----------------------------------------
  /* eslint-disable react-you-might-not-need-an-effect/no-event-handler, react-you-might-not-need-an-effect/no-derived-state -- Accessibility announcement requires effect */
  useEffect(() => {
    if (isEditing) {
      setAnnouncement(`Editing ${link.type || 'URL'}`)
    }
  }, [isEditing, link.type])
  /* eslint-enable react-you-might-not-need-an-effect/no-event-handler, react-you-might-not-need-an-effect/no-derived-state */

  // ----------------------------------------
  // Focus restoration helper
  // ----------------------------------------
  const restoreFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (isMountedRef.current && penButtonRef.current) {
        penButtonRef.current.focus()
      }
    })
  }, [])

  // ----------------------------------------
  // The end of an edit
  // ----------------------------------------
  /**
   * Shows the address as a link again. One that is not valid stays in its
   * field, with the reason.
   *
   * @returns Whether the edit has ended.
   */
  const endEdit = useCallback((): boolean => {
    if (!isAddressValid) {
      showReasonSoon.flush()
      return false
    }
    setIsEditing(false)
    if (link.url === addressBeforeEdit) return true

    setShowSaveSuccess(true)
    setAnnouncement('URL saved successfully')
    if (successTimeoutRef.current) {
      clearTimeout(successTimeoutRef.current)
    }
    successTimeoutRef.current = setTimeout(() => {
      setShowSaveSuccess(false)
      setAnnouncement('')
    }, 2000)
    return true
  }, [addressBeforeEdit, isAddressValid, link.url, showReasonSoon])

  // Enter and Save URL
  const handleSave = useCallback(() => {
    if (endEdit()) restoreFocus()
  }, [endEdit, restoreFocus])

  // Escape
  const handleCancel = useCallback(() => {
    showReasonSoon.cancel()
    onUrlChange(addressBeforeEdit)
    // One from a draft was wrong before this edit: only its field can show it
    const isWrongAgain = !isValidUrl(addressBeforeEdit).valid
    setIsReasonShown(isWrongAgain)
    if (isWrongAgain) return

    setIsEditing(false)
    setAnnouncement('Edit cancelled')
    restoreFocus()
  }, [addressBeforeEdit, onUrlChange, restoreFocus, showReasonSoon])

  const handleEditStart = useCallback(() => {
    setAddressBeforeEdit(link.url)
    isFocusWantedRef.current = true
    setShowSaveSuccess(false)
    setIsEditing(true)
  }, [link.url])

  // ----------------------------------------
  // Keyboard handler
  // ----------------------------------------
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation()
      // Enter and Escape of an IME conversion belong to the conversion. 229:
      // Safari sends the Enter that confirms it after the conversion has ended
      if (e.nativeEvent.isComposing || e.keyCode === 229) return

      if (e.key === 'Enter') {
        e.preventDefault()
        handleSave()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        handleCancel()
      }
    },
    [handleSave, handleCancel],
  )

  // ----------------------------------------
  // The focus leaves the row
  // ----------------------------------------
  const handleRowBlur = useCallback(
    (e: React.FocusEvent<HTMLElement>) => {
      // The whole window lost the focus: the user comes back to this field
      if (e.target === document.activeElement) return

      const goesTo = e.relatedTarget
      const staysInRow =
        e.currentTarget.contains(goesTo) ||
        // The menu of the type is drawn elsewhere on the page
        goesTo?.closest('[data-link-type-menu]')
      // A wrong address stays in its field
      if (staysInRow || !isAddressValid) return

      if (!goesTo) {
        endEdit()
        return
      }
      // Once the focus has arrived. The end of the edit takes the field off the
      // page, and a dialog of Radix that sees this while nothing has the focus
      // takes the focus itself: Tab would not reach the next control
      document.addEventListener(
        'focusin',
        () => {
          if (isMountedRef.current) endEdit()
        },
        { once: true },
      )
    },
    [endEdit, isAddressValid],
  )

  /**
   * A press on a button of the row leaves the focus in the field. Safari takes
   * it away otherwise and gives it to nothing, as if the user had left the row.
   */
  const handleRowMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    // React hands up a press in the menu of the type too
    if (startedOnOwnElement(e) && e.target !== inputRef.current) {
      e.preventDefault()
    }
  }, [])

  // ----------------------------------------
  // Delete handler with undo toast
  // ----------------------------------------
  const handleDelete = useCallback(() => {
    onDelete()

    if (onUndoDelete) {
      toast(`Link deleted`, {
        id: LINK_DELETED_TOAST_ID,
        description: link.type ? `${link.type} link removed` : 'Link removed',
        duration: TOAST_WITH_ACTION_DURATION_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            onUndoDelete()
          },
        },
      })
    }
  }, [onDelete, onUndoDelete, link.type])

  // ----------------------------------------
  // Input change handler
  // ----------------------------------------
  const handleInputChange = useCallback(
    (typed: string) => {
      // The browser takes plain spaces off, and not the one a formatted text has
      const value = typed.trim()
      onUrlChange(value)
      if (isValidUrl(value).valid) {
        showReasonSoon.cancel()
        setIsReasonShown(false)
      } else {
        showReasonSoon()
      }
    },
    [onUrlChange, showReasonSoon],
  )

  return {
    isEditing,
    error: isReasonShown ? reason : null,
    isAddressValid,
    showSaveSuccess,
    announcement,
    inputRef,
    penButtonRef,
    handleInputChange,
    handleSave,
    handleEditStart,
    handleKeyDown,
    handleRowBlur,
    handleRowMouseDown,
    handleDelete,
  }
}
