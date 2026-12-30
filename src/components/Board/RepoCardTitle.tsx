'use client'

import { memo } from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { showAddress } from '@/lib/utils/show-address'

interface RepoCardTitleProps {
  /** `owner/name`, shown as it is when the owner is not known on its own */
  title: string
  /** GitHub account or organization that owns the repository */
  repoOwner?: string
  /** Name of the repository without its owner */
  repoName?: string
  /**
   * Where the title leads, in a new tab. Without it the title is a text: the
   * copy of a card that is dragged and the Move dialog
   */
  href?: string
  /** Classes for the place it stands in */
  className?: string
}

/**
 * The title of a repository card: the owner on a line of its own, small and
 * quiet, and the name of the repository below it.
 *
 * Exists because `owner/name` in one weight gave up to 59% of a title to the
 * owner, who is the same on most cards of a board, and wrapped the name that
 * tells the cards apart. Used by {@link RepoCard} and by the copy of the card
 * that follows the pointer during a drag ({@link KanbanDragView}).
 *
 * The slash stays in the text for a screen reader and for copying, so the
 * heading still reads `owner/name`.
 *
 * With `href` the owner and the name are one link ({@link findTitleUrl}). It is
 * a real link and not `window.open`, which ad blockers disable. It is also a
 * place the card is dragged by: `data-lifts-card` lets a press through to the
 * sensors ({@link mayStartDrag}), and {@link ignoreClickAfterLift} keeps the
 * link closed after a drag.
 *
 * @param title - `owner/name`, the fallback for a card without the two parts.
 * @param repoOwner - The owner.
 * @param repoName - The repository.
 * @param href - Where the title leads.
 * @param className - Classes for the place it stands in.
 * @returns A level 3 heading.
 * @example
 * <RepoCardTitle title="laststance/gitbox" repoOwner="laststance" repoName="gitbox" href="https://gitbox-laststance.vercel.app/" />
 */
export const RepoCardTitle = memo(function RepoCardTitle({
  title,
  repoOwner,
  repoName,
  href,
  className,
}: RepoCardTitleProps) {
  const ownerAndName =
    repoOwner && repoName ? (
      <>
        <span className="text-muted-foreground block text-xs font-normal">
          {repoOwner}
          <span className="sr-only">/</span>
        </span>
        <span className="block underline-offset-4 group-hover/title:underline">
          {repoName}
        </span>
      </>
    ) : (
      title
    )

  return (
    // wrap-anywhere: a repository name without a hyphen (snake_case) has no
    // place to break. The title could not get narrower than that one piece
    // and pushed the menu button out of the card, where the mouse does not
    // reach it. Now the piece breaks where the line ends.
    <h3
      className={cn(
        'text-foreground text-sm font-semibold wrap-anywhere',
        className,
      )}
      data-testid="repo-name"
    >
      {href ? (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              {/* w-fit: the empty part of the row belongs to the card. The
                  4px at either side are room for the focus ring, taken back
                  by the margin, as on the buttons at the foot of a card.
                  touch-callout: iOS would show a preview of the page over a
                  card that a resting finger has lifted */}
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                data-lifts-card
                className="group/title focus-visible:ring-ring -mx-1 block w-fit max-w-[calc(100%+0.5rem)] rounded-sm px-1 [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:outline-none"
              >
                {ownerAndName}
              </a>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              align="start"
              className="max-w-[min(32rem,calc(100vw-2rem))] break-all"
            >
              {showAddress(href)}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        ownerAndName
      )}
    </h3>
  )
})
