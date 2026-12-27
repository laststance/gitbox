'use client'

import { ChevronRight } from 'lucide-react'
import { memo } from 'react'

import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository } from '@/lib/portfolio/model'

interface ArchivedRepositoriesProps {
  repositories: readonly PortfolioRepository[]
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * The repositories in the stage `Archived`, in a list that is closed at
 * first. They have no column and cannot be dragged: a row opens the details,
 * where the stage can be changed.
 *
 * Rendered by {@link FocusBoard}, under the columns.
 *
 * @example
 * <ArchivedRepositories repositories={archived} onOpenDetails={openDetails} />
 */
export const ArchivedRepositories = memo(function ArchivedRepositories({
  repositories,
  onOpenDetails,
}: ArchivedRepositoriesProps) {
  if (repositories.length === 0) return null

  return (
    <details className="group mt-6 text-sm">
      <summary className="focus-visible:ring-link flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm py-2 pr-2 font-medium focus-visible:ring-2 focus-visible:outline-none pointer-coarse:py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 transition-transform group-open:rotate-90"
        />
        Archived · {repositories.length}
      </summary>
      <ul className="mt-1 divide-y rounded-lg border">
        {repositories.map((repository) => (
          <li key={repository.id} data-repository-id={repository.id}>
            <button
              type="button"
              data-card-control="details"
              aria-label={`Details of ${repository.fullName}`}
              className="hover:bg-muted/40 focus-visible:ring-link flex w-full scroll-mb-24 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg px-4 py-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
              onClick={() => onOpenDetails(repository)}
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="text-muted-foreground">
                  {repository.owner}/
                </span>
                <span className="font-medium">{repository.name}</span>
              </span>
              <span className="text-muted-foreground whitespace-nowrap">
                {describeLastPush(repository.lastPush)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
})
