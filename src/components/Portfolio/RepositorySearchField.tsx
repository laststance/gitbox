'use client'

import { Search } from 'lucide-react'
import { memo, useEffect, useRef } from 'react'

import { Input } from '@/components/ui/input'
import { isOverlayOpen } from '@/lib/utils/is-overlay-open'
import { isTypingTarget } from '@/lib/utils/is-typing-target'

interface RepositorySearchFieldProps {
  searchText: string
  onSearchTextChange: (searchText: string) => void
}

/**
 * The search over the repositories of a page. The key `/` puts the focus into
 * it, unless the user types somewhere or a layer lies over the page.
 *
 * Rendered by {@link RepositoryInbox}, {@link FocusBoard} and
 * {@link ProjectCockpit}. {@link ShortcutsHelp} names the key on the pages
 * that have this field.
 *
 * @example
 * <RepositorySearchField searchText={searchText} onSearchTextChange={search} />
 */
export const RepositorySearchField = memo(function RepositorySearchField({
  searchText,
  onSearchTextChange,
}: RepositorySearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const focusOnSlash = (event: KeyboardEvent): void => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      // The key belongs to a field or to the layer on top
      if (isTypingTarget(event.target) || isOverlayOpen()) return
      // Else the browser types the slash into the field that has the focus now
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', focusOnSlash)
    return (): void => window.removeEventListener('keydown', focusOnSlash)
  }, [])

  return (
    <div className="relative min-w-0 flex-1 basis-56 @max-lg:basis-full">
      <Search
        className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        aria-label="Search repositories"
        aria-keyshortcuts="/"
        placeholder="Search repositories"
        value={searchText}
        onChange={(event) => onSearchTextChange(event.target.value)}
        autoComplete="off"
        className="bg-background pl-9 shadow-none pointer-coarse:h-11"
      />
    </div>
  )
})
