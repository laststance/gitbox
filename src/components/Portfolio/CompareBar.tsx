'use client'

import { Columns2 } from 'lucide-react'
import { memo } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { isHTMLElement } from '@/lib/utils/dom'

import { CompareTable } from './CompareTable'
import { focusWithoutJump } from './focus-without-jump'
import { describePicked } from './useCompare'

interface CompareBarProps {
  /** `picked` of {@link useCompare}. */
  picked: readonly PortfolioRepository[]
  /** `clearPicked` of {@link useCompare}. */
  onClear: () => void
}

/**
 * Says how many repositories are picked and opens the comparison.
 *
 * It stays at the bottom of the window while one is picked: the cards can be
 * many screens apart. Render it as the last child of the page, which is what
 * it sticks to. Rendered by {@link FocusBoard} and {@link ProjectCockpit}.
 *
 * @example
 * <CompareBar picked={picked} onClear={clearPicked} />
 */
export const CompareBar = memo(function CompareBar({
  picked,
  onClear,
}: CompareBarProps) {
  const pickedText = describePicked(picked.length)

  const clear = (): void => {
    const lastPickedId = picked.at(-1)?.id
    const isKeyboardUser =
      document.activeElement?.matches(':focus-visible') ?? false
    flushSync(onClear)
    focusCompareCheckbox(lastPickedId, isKeyboardUser)
  }

  return (
    <>
      {/* On the page from the start, so a screen reader hears it change */}
      <p role="status" className="sr-only">
        {picked.length > 0 && pickedText}
      </p>
      {picked.length > 0 && (
        <div className="bg-popover text-popover-foreground sticky bottom-4 z-20 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl border py-2 pr-2 pl-4 text-sm shadow-lg">
          <p aria-hidden className="mr-2 tabular-nums">
            {pickedText}
            {picked.length === 1 && '. Pick one more.'}
          </p>
          <Dialog>
            <DialogTrigger asChild>
              <Button
                size="sm"
                disabled={picked.length < 2}
                className="pointer-coarse:h-11"
              >
                <Columns2 aria-hidden />
                Compare
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl">
              <DialogHeader>
                <DialogTitle>Compare repositories</DialogTitle>
                <DialogDescription>
                  Which one needs you first?
                </DialogDescription>
              </DialogHeader>
              <CompareTable repositories={picked} />
            </DialogContent>
          </Dialog>
          <Button
            variant="ghost"
            size="sm"
            onClick={clear}
            className="pointer-coarse:h-11"
          >
            Clear
          </Button>
        </div>
      )}
    </>
  )
})

/**
 * Puts the focus on the box of a repository, or on what comes first in its
 * place: the bar went, and took the button that had the focus with it.
 */
function focusCompareCheckbox(
  repositoryId: number | undefined,
  isKeyboardUser: boolean,
): void {
  const checkbox =
    document.querySelector(`[data-compare-id="${repositoryId}"]`) ??
    // A search hides that card
    document.querySelector('[data-compare-id], input[type="search"]')
  if (isHTMLElement(checkbox)) focusWithoutJump(checkbox, isKeyboardUser)
}
