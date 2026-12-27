'use client'

import { nanoid } from '@reduxjs/toolkit'
import { Plus } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { CreateLinkTypeDialog } from '@/components/Modals/CreateLinkTypeDialog'
import { Button } from '@/components/ui/button'
import {
  EditableUrlItem,
  type ProjectLink,
} from '@/components/ui/editable-url-item'
import { Label } from '@/components/ui/label'
import { type UserPresetOption } from '@/components/ui/link-type-combobox'
import { LINK_DELETED_TOAST_ID } from '@/hooks/ui/useEditableUrl'
import { getUserPresets, type UserPreset } from '@/lib/actions/user-presets'

interface LinkManagerProps {
  /** Current links array */
  links: ProjectLink[]
  /** Callback when links change (add, edit, delete) */
  onLinksChange: (links: ProjectLink[]) => void
}

/**
 * Link management section within NoteModal.
 *
 * Manages link CRUD operations with:
 * - `links` holds each address as it is typed, also one that is not valid yet
 * - Undo delete support
 * - User custom presets + built-in presets
 * - Create custom link type dialog
 *
 * @example
 * <LinkManager
 *   links={links}
 *   onLinksChange={handleLinksChange}
 * />
 */
export const LinkManager = memo(function LinkManager({
  links,
  onLinksChange,
}: LinkManagerProps) {
  // One key per row, in the order of the links. The address that is typed into
  // a row lives in the row until it is saved, so React has to keep the row when
  // its type changes, and when a row above it goes. Not saved with the links
  const [rowKeys, setRowKeys] = useState<string[]>([])
  if (rowKeys.length !== links.length) {
    // The dialog has opened, or a link was added at the end
    setRowKeys(links.map((_, index) => rowKeys[index] ?? nanoid()))
  }

  const containerRef = useRef<HTMLDivElement>(null)

  // Undo delete support
  const [deletedLink, setDeletedLink] = useState<{
    link: ProjectLink
    index: number
  } | null>(null)

  // User custom presets
  const [userPresets, setUserPresets] = useState<UserPresetOption[]>([])
  const [showCreateDialog, setShowCreateDialog] = useState(false)

  // Load user presets on mount
  useEffect(() => {
    let mounted = true
    getUserPresets()
      .then((result) => {
        if (mounted && result.success) {
          setUserPresets(result.data)
        }
      })
      .catch(() => {
        // Silently fail - user can still use built-in presets
      })
    return (): void => {
      mounted = false
    }
  }, [])

  /**
   * Add a new empty URL entry and auto-enter edit mode
   */
  const handleAddUrl = useCallback(() => {
    onLinksChange([...links, { url: '', type: 'vercel' }])
  }, [links, onLinksChange])

  /**
   * Handler for when a new custom preset is created
   */
  const handlePresetCreated = useCallback((preset: UserPreset) => {
    setUserPresets((prev) => [...prev, preset])
  }, [])

  /**
   * Handle URL change from EditableUrlItem
   */
  const handleUrlChange = useCallback(
    (index: number, url: string) => {
      const newLinks = links.map((link, i) =>
        i === index ? { ...link, url } : link,
      )
      onLinksChange(newLinks)
    },
    [links, onLinksChange],
  )

  /**
   * Handle URL type change from EditableUrlItem
   */
  const handleUrlTypeChange = useCallback(
    (index: number, type: string) => {
      const newLinks = links.map((link, i) =>
        i === index ? { ...link, type } : link,
      )
      onLinksChange(newLinks)
    },
    [links, onLinksChange],
  )

  /**
   * Handle URL removal with undo support
   */
  const handleRemoveUrl = useCallback(
    (index: number) => {
      const linkToDelete = links[index]
      if (!linkToDelete) return
      const newLinks = links.filter((_, i) => i !== index)
      // flushSync: the row that takes this place is on the page afterwards
      flushSync(() => {
        setDeletedLink({ link: linkToDelete, index })
        setRowKeys(rowKeys.filter((_, i) => i !== index))
        onLinksChange(newLinks)
      })
      // The pressed button is gone with its row, and the focus with it
      const nextIndex = Math.min(index, newLinks.length - 1)
      const nextControl = newLinks.length
        ? `url-delete-${nextIndex}`
        : 'add-url-button'
      containerRef.current
        ?.querySelector<HTMLElement>(`[data-testid="${nextControl}"]`)
        ?.focus()
    },
    [links, onLinksChange, rowKeys],
  )

  /**
   * Handle undo delete
   */
  const handleUndoDelete = useCallback(() => {
    if (!deletedLink) return
    const { link, index } = deletedLink
    const insertIndex = Math.min(index, links.length)
    const newLinks = [...links]
    newLinks.splice(insertIndex, 0, link)
    setRowKeys([
      ...rowKeys.slice(0, insertIndex),
      nanoid(),
      ...rowKeys.slice(insertIndex),
    ])
    setDeletedLink(null)
    onLinksChange(newLinks)
  }, [deletedLink, links, onLinksChange, rowKeys])

  // "Undo" of the toast is the function from before the link was deleted. It
  // has to put the link into the list as it is when it is pressed
  const undoDeleteRef = useRef(handleUndoDelete)
  useEffect(() => {
    undoDeleteRef.current = handleUndoDelete
  }, [handleUndoDelete])

  // Without the dialog there is no list to put it into
  useEffect(
    () => (): void => {
      toast.dismiss(LINK_DELETED_TOAST_ID)
    },
    [],
  )

  return (
    <div ref={containerRef} className="space-y-4">
      <div className="flex items-center justify-between">
        <Label>Links</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddUrl}
          data-testid="add-url-button"
        >
          <Plus className="mr-1 h-4 w-4" />
          Add URL
        </Button>
      </div>

      {links.length > 0 && (
        <ul className="space-y-3" data-testid="url-list">
          {links.map((link, index) => (
            <li key={rowKeys[index]}>
              <EditableUrlItem
                link={link}
                index={index}
                onUrlChange={(url) => handleUrlChange(index, url)}
                onTypeChange={(type) => handleUrlTypeChange(index, type)}
                onDelete={() => handleRemoveUrl(index)}
                onUndoDelete={() => undoDeleteRef.current()}
                userPresets={userPresets}
                onAddCustomClick={() => setShowCreateDialog(true)}
                autoEdit={link.url === '' && index === links.length - 1}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Create Custom Link Type Dialog */}
      <CreateLinkTypeDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        onCreated={handlePresetCreated}
      />
    </div>
  )
})
