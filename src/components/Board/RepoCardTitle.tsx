'use client'

import { memo } from 'react'

import { cn } from '@/lib/utils'

interface RepoCardTitleProps {
  /** `owner/name`, shown as it is when the owner is not known on its own */
  title: string
  /** GitHub account or organization that owns the repository */
  repoOwner?: string
  /** Name of the repository without its owner */
  repoName?: string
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
 * @param title - `owner/name`, the fallback for a card without the two parts.
 * @param repoOwner - The owner.
 * @param repoName - The repository.
 * @param className - Classes for the place it stands in.
 * @returns A level 3 heading.
 * @example
 * <RepoCardTitle title="laststance/gitbox" repoOwner="laststance" repoName="gitbox" />
 */
export const RepoCardTitle = memo(function RepoCardTitle({
  title,
  repoOwner,
  repoName,
  className,
}: RepoCardTitleProps) {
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
      {repoOwner && repoName ? (
        <>
          <span className="text-muted-foreground block text-xs font-normal">
            {repoOwner}
            <span className="sr-only">/</span>
          </span>
          <span className="block">{repoName}</span>
        </>
      ) : (
        title
      )}
    </h3>
  )
})
