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
  /** The link data */
  link: ProjectLink
  /** Callback when URL changes */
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
  /** Current edit value in the input */
  editValue: string
  /** Validation error message. Up to 300 ms behind the typed text */
  error: string | null
  /** Whether the typed text can be stored as it is now */
  isAddressValid: boolean
  /** Whether save is in progress */
  isSaving: boolean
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
  /** Handle save action */
  handleSave: () => void
  /** Handle cancel action */
  handleCancel: () => void
  /** Handle edit start (pen icon click) */
  handleEditStart: () => void
  /** Handle keyboard events on input */
  handleKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  /** Stores the address when the focus leaves the row that is edited */
  handleRowBlur: (e: React.FocusEvent<HTMLElement>) => void
  /** Keeps the focus in the field while a button of the row is pressed */
  handleRowMouseDown: (e: React.MouseEvent<HTMLElement>) => void
  /** Handle delete action */
  handleDelete: () => void
}

/**
 * Hook for managing editable URL item state and behavior.
 *
 * Encapsulates all editing lifecycle: state management, validation,
 * focus coordination and accessibility announcements.
 *
 * The typed address is held here until it is stored: by Enter, by Save URL, or
 * when the focus leaves the row, wherever it leaves from. One that is not valid
 * stays in its field with the reason. Escape and Delete throw it away.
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
 * // Use url.handleSave, url.handleCancel for actions
 */
export function useEditableUrl({
  link,
  onUrlChange,
  onDelete,
  onUndoDelete,
  autoEdit = false,
}: UseEditableUrlParams): UseEditableUrlReturn {
  // ----------------------------------------
  // State
  // ----------------------------------------
  const [isEditing, setIsEditing] = useState(autoEdit)
  const [editValue, setEditValue] = useState(link.url)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [showSaveSuccess, setShowSaveSuccess] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  // ----------------------------------------
  // Refs for race condition prevention
  // ----------------------------------------
  const isMountedRef = useRef(true)
  const isSavingRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const penButtonRef = useRef<HTMLButtonElement>(null)
  const successTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ----------------------------------------
  // Debounced validation
  // ----------------------------------------
  const debouncedValidate = useMemo(
    () =>
      debounce((value: string) => {
        if (!isMountedRef.current) return
        const result = isValidUrl(value)
        setError(result.error ?? null)
      }, 300),
    [],
  )

  // ----------------------------------------
  // Cleanup on unmount
  // ----------------------------------------
  useEffect(() => {
    isMountedRef.current = true
    return (): void => {
      isMountedRef.current = false
      debouncedValidate.cancel()
      isSavingRef.current = false
      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current)
      }
    }
  }, [debouncedValidate])

  // ----------------------------------------
  // Imperative focus management
  // ----------------------------------------
  useEffect(() => {
    // eslint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- Imperative DOM focus requires effect
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // ----------------------------------------
  // Sync editValue when link.url changes externally
  // This is a controlled component pattern - sync internal state with props
  // ----------------------------------------
  /* eslint-disable react-you-might-not-need-an-effect/no-event-handler, react-you-might-not-need-an-effect/no-derived-state */
  useEffect(() => {
    if (!isEditing) {
      setEditValue(link.url)
    }
  }, [link.url, isEditing])
  /* eslint-enable react-you-might-not-need-an-effect/no-event-handler, react-you-might-not-need-an-effect/no-derived-state */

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
  // Store the typed address
  // ----------------------------------------
  /**
   * Hands the typed address to the list and ends the edit.
   *
   * @returns `false` when the address is not valid: the row stays open then,
   *   with the reason.
   */
  const storeAddress = useCallback((): boolean => {
    if (isSavingRef.current) return true
    debouncedValidate.cancel()

    const trimmedValue = editValue.trim()

    // Now, not by the reason on the screen: that one is up to 300 ms old
    const result = isValidUrl(trimmedValue)
    setError(result.error ?? null)
    if (!result.valid) return false

    if (trimmedValue === link.url.trim()) {
      setIsEditing(false)
      return true
    }

    isSavingRef.current = true
    setIsSaving(true)
    setAnnouncement('Saving…')

    try {
      onUrlChange(trimmedValue)
      if (!isMountedRef.current) return true

      setShowSaveSuccess(true)
      setAnnouncement('URL saved successfully')
      setIsEditing(false)

      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current)
      }
      successTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setShowSaveSuccess(false)
          setAnnouncement('')
        }
      }, 2000)
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false)
        isSavingRef.current = false
      }
    }
    return true
  }, [editValue, link.url, onUrlChange, debouncedValidate])

  // ----------------------------------------
  // Save handler (Enter and Save URL)
  // ----------------------------------------
  const handleSave = useCallback(() => {
    if (storeAddress()) restoreFocus()
  }, [storeAddress, restoreFocus])

  // ----------------------------------------
  // Cancel handler
  // ----------------------------------------
  const handleCancel = useCallback(() => {
    debouncedValidate.cancel()
    setEditValue(link.url)
    setError(null)
    setIsEditing(false)
    setAnnouncement('Edit cancelled')
    restoreFocus()
  }, [link.url, debouncedValidate, restoreFocus])

  // ----------------------------------------
  // Edit start handler
  // ----------------------------------------
  const handleEditStart = useCallback(() => {
    setEditValue(link.url)
    setError(null)
    setShowSaveSuccess(false)
    setIsEditing(true)
  }, [link.url])

  // ----------------------------------------
  // Keyboard handler
  // ----------------------------------------
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation()

      if (e.key === 'Enter') {
        if (e.nativeEvent.isComposing) return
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
      if (staysInRow) return

      if (!goesTo) {
        storeAddress()
        return
      }
      // Once the focus has arrived. Storing takes the field off the page, and a
      // dialog of Radix that sees this while nothing has the focus takes the
      // focus itself: Tab would not reach the next control
      document.addEventListener(
        'focusin',
        () => {
          if (isMountedRef.current) storeAddress()
        },
        { once: true },
      )
    },
    [storeAddress],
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
    (value: string) => {
      setEditValue(value)
      debouncedValidate(value)
    },
    [debouncedValidate],
  )

  return {
    isEditing,
    editValue,
    error,
    isAddressValid: isValidUrl(editValue).valid,
    isSaving,
    showSaveSuccess,
    announcement,
    inputRef,
    penButtonRef,
    handleInputChange,
    handleSave,
    handleCancel,
    handleEditStart,
    handleKeyDown,
    handleRowBlur,
    handleRowMouseDown,
    handleDelete,
  }
}
