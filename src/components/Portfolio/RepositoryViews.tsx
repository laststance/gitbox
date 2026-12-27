'use client'

import { memo, useEffect, useRef, type Ref } from 'react'

interface RepositoryViewsProps {
  /** The views in their order. `count` is `null` while it is not known. */
  views: readonly { id: string; label: string; count: number | null }[]
  viewId: string
  /** Called with the `id` of the pressed view. */
  onViewChange: (viewId: string) => void
  /** The pressed view: it takes the focus when nothing is left to take it. */
  pressedRef: Ref<HTMLButtonElement>
}

/**
 * The views of a page over many repositories, each with its number.
 *
 * A strip that scrolls sideways where they do not fit. Rendered by
 * {@link RepositoryInbox} and {@link ProjectCockpit}.
 *
 * @example
 * <RepositoryViews
 *   pressedRef={pressedViewRef}
 *   views={[{ id: 'active', label: 'Active', count: 3 }]}
 *   viewId="active"
 *   onViewChange={(view) => changeParams({ view })}
 * />
 */
export const RepositoryViews = memo(function RepositoryViews({
  views,
  viewId,
  onViewChange,
  pressedRef,
}: RepositoryViewsProps) {
  const stripRef = useRef<HTMLElement>(null)

  // The strip scrolls where the views do not fit: the pressed one can lie
  // outside, also when the address chose it
  useEffect(() => {
    stripRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [viewId])

  return (
    // The ring of a focused view is drawn inside it: the strip cuts off the rest
    <nav
      ref={stripRef}
      aria-label="Views"
      className="mt-6 flex gap-1 overflow-x-auto border-b"
    >
      {views.map(({ id, label, count }) => (
        <button
          key={id}
          ref={id === viewId ? pressedRef : undefined}
          type="button"
          aria-pressed={id === viewId}
          onClick={() => onViewChange(id)}
          className="text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground focus-visible:ring-ring rounded-t-sm border-b-2 border-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset pointer-coarse:py-3"
        >
          {label}{' '}
          <span className="ml-0.5 text-xs font-normal tabular-nums">
            {count ?? (
              <>
                <span aria-hidden>…</span>
                <span className="sr-only">Loading counts…</span>
              </>
            )}
          </span>
        </button>
      ))}
    </nav>
  )
})
