'use client'

import { ChevronRight, GitFork, Lock } from 'lucide-react'
import { memo } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository, Stage } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

import { OpenWorkText } from './OpenWorkText'
import { RepositoryHealth } from './RepositoryHealth'
import { StageSelect } from './StageSelect'

/**
 * The columns of a wide list and the lines of a narrow one. The list asks for
 * its own width and not for the window's: the sidebar takes a part of that.
 * {@link RepositoryRowSkeleton} has the same.
 */
export const ROW_GRID_CLASS =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 compact:py-1.5 @4xl:grid-cols-[auto_minmax(0,1fr)_6.5rem_7.5rem_5.5rem_8.5rem_9rem_auto] @4xl:gap-x-4'

/** Keeps a focused control out from under the bar that stays at the top. */
const BELOW_BAR_CLASS = 'scroll-mt-20'

interface RepositoryRowProps {
  repository: PortfolioRepository
  isSelected: boolean
  onSelectedChange: (repositoryId: number, isSelected: boolean) => void
  onStageChange: (repository: PortfolioRepository, stage: Stage) => void
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * One repository in the list of Repository Inbox.
 *
 * The whole row opens the details: the button at its end is stretched over
 * it, under the checkbox and the stage. So there is one stop for the Tab key
 * and one name to hear. Rendered by {@link RepositoryInbox}, which finds a row
 * by `data-repository-id` and its controls by `data-row-control`.
 *
 * @example
 * <RepositoryRow
 *   repository={repository}
 *   isSelected={false}
 *   onSelectedChange={select}
 *   onStageChange={moveToStage}
 *   onOpenDetails={openDetails}
 * />
 */
export const RepositoryRow = memo(function RepositoryRow({
  repository,
  isSelected,
  onSelectedChange,
  onStageChange,
  onOpenDetails,
}: RepositoryRowProps) {
  const { fullName, priority } = repository
  const secondLine = repository.nextAction || repository.description

  return (
    <li
      data-repository-id={repository.id}
      className={cn(
        ROW_GRID_CLASS,
        'relative text-sm',
        // No more than 25%: the edge of the checkbox needs 3:1 on it (Rust)
        isSelected ? 'bg-muted/25' : 'hover:bg-muted/25',
      )}
    >
      <Checkbox
        className={cn('z-10', BELOW_BAR_CLASS)}
        aria-label={`Select ${fullName}`}
        checked={isSelected}
        onCheckedChange={(checked) =>
          onSelectedChange(repository.id, checked === true)
        }
      />

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="min-w-0 wrap-anywhere">
            <span className="text-muted-foreground">{repository.owner}/</span>
            <span className="font-medium">{repository.name}</span>
          </h2>
          {repository.visibility !== 'public' && (
            <Lock
              role="img"
              aria-label={
                repository.visibility === 'internal' ? 'Internal' : 'Private'
              }
              className="text-muted-foreground size-3.5 shrink-0"
            />
          )}
          {repository.isFork && (
            <GitFork
              role="img"
              aria-label="Fork"
              className="text-muted-foreground size-3.5 shrink-0"
            />
          )}
          {repository.isArchivedOnGitHub && (
            <Badge variant="outline" className="font-normal">
              Archived on GitHub
            </Badge>
          )}
          {priority !== 'Normal' && (
            <Badge variant="outline" className="font-normal">
              {priority} priority
            </Badge>
          )}
        </div>
        {secondLine && (
          <p
            className={cn(
              'mt-0.5 truncate',
              // What the owner wrote stands out from what GitHub says
              repository.nextAction
                ? 'text-foreground'
                : 'text-muted-foreground',
            )}
          >
            {repository.nextAction && (
              <span className="text-muted-foreground">Next: </span>
            )}
            {secondLine}
          </p>
        )}
      </div>

      {/* One wrapping line on a narrow list, four columns on a wide one */}
      <div className="text-muted-foreground col-span-2 col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 @4xl:contents">
        <span className="max-@4xl:empty:hidden truncate">
          {repository.language}
        </span>
        <span className="whitespace-nowrap">
          {describeLastPush(repository.lastPush)}
        </span>
        <RepositoryHealth repository={repository} />
        <OpenWorkText openWork={repository.openWork} />
      </div>

      <div className="max-@4xl:col-span-2 max-@4xl:col-start-2 z-10">
        <StageSelect
          data-row-control="stage"
          label={`Stage of ${fullName}`}
          stage={repository.stage}
          className={cn('w-36', BELOW_BAR_CLASS)}
          onStageChange={(stage) => onStageChange(repository, stage)}
        />
      </div>

      <Button
        data-row-control="details"
        variant="ghost"
        size="icon"
        className={cn(
          // The button itself is not `relative`: the row is what it covers
          'text-muted-foreground max-@4xl:col-start-3 max-@4xl:row-start-1 after:absolute after:inset-0',
          BELOW_BAR_CLASS,
        )}
        aria-label={`Details of ${fullName}`}
        onClick={() => onOpenDetails(repository)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </li>
  )
})
