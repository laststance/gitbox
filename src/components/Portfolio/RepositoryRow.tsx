'use client'

import { ChevronRight, GitFork, Lock } from 'lucide-react'
import { memo } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository, Stage } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

import { CiFailingBadge } from './CiFailingBadge'
import { OlderHumanCommit } from './DefaultBranchTexts'
import { OpenWorkText } from './OpenWorkText'
import {
  CHECKBOX_FOCUS_CLASS,
  ROW_DETAILS_CLASS,
  ROW_GRID_CLASS,
  ROW_STAGE_CLASS,
} from './repository-row-layout'
import { RepositoryHealth } from './RepositoryHealth'
import { StageSelect } from './StageSelect'

/** Keeps a focused control out from under the bar that stays at the top. */
const BELOW_BAR_CLASS = 'scroll-mt-20'

/** A mark behind the name: private, a fork. */
const ROW_MARK_CLASS =
  'text-muted-foreground mr-1 inline size-3.5 align-[-0.125em]'
/** A word behind the name. It stays in one piece. */
const ROW_BADGE_CLASS = 'mr-1 py-0 font-normal whitespace-nowrap'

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
        'group relative text-sm',
        // No more than 25%: the edge of the checkbox needs 3:1 on it (Rust).
        // That fill alone can hardly be seen, so a selected row has a bar too
        isSelected
          ? 'bg-muted/25 shadow-[inset_3px_0_0_var(--primary)]'
          : 'hover:bg-muted/25',
      )}
    >
      <Checkbox
        className={cn('z-10', CHECKBOX_FOCUS_CLASS, BELOW_BAR_CLASS)}
        aria-label={`Select ${fullName}`}
        checked={isSelected}
        onCheckedChange={(checked) =>
          onSelectedChange(repository.id, checked === true)
        }
      />

      <div className="min-w-0">
        {/* One flow of text, with spaces between its parts: a mark follows the
            last word of a name that takes two lines */}
        <div className="wrap-anywhere">
          <h2 className="inline pr-1 group-hover:underline">
            <span className="text-muted-foreground">{repository.owner}/</span>
            <span className="font-medium">{repository.name}</span>
          </h2>{' '}
          {repository.visibility !== 'public' && (
            <Lock
              role="img"
              aria-label={
                repository.visibility === 'internal' ? 'Internal' : 'Private'
              }
              className={ROW_MARK_CLASS}
            />
          )}
          {repository.isFork && (
            <GitFork role="img" aria-label="Fork" className={ROW_MARK_CLASS} />
          )}
          {repository.isArchivedOnGitHub && (
            <Badge variant="outline" className={ROW_BADGE_CLASS}>
              Archived on GitHub
            </Badge>
          )}
          {priority !== 'Normal' && (
            <Badge variant="outline" className={ROW_BADGE_CLASS}>
              {priority} priority
            </Badge>
          )}
          <CiFailingBadge defaultBranch={repository.defaultBranch} />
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
      <div className="text-muted-foreground col-span-2 col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 @max-md:gap-x-3 @max-md:text-xs @4xl:contents">
        <span className="truncate @max-4xl:empty:hidden">
          {repository.language}
        </span>
        {/* Two entries of the line, or one column: the second under the first */}
        <div className="contents @4xl:block">
          <span className="whitespace-nowrap">
            {describeLastPush(repository.lastPush)}
          </span>
          <OlderHumanCommit
            repository={repository}
            className="@4xl:block @4xl:text-xs"
          />
        </div>
        <RepositoryHealth repository={repository} />
        <OpenWorkText openWork={repository.openWork} />
      </div>

      <div className={cn('z-10', ROW_STAGE_CLASS)}>
        <StageSelect
          data-row-control="stage"
          label={`Stage of ${fullName}`}
          stage={repository.stage}
          className={cn('w-36 bg-transparent', BELOW_BAR_CLASS)}
          onStageChange={(stage) => onStageChange(repository, stage)}
        />
      </div>

      <Button
        data-row-control="details"
        variant="ghost"
        size="icon"
        className={cn(
          // The button itself is not `relative`: the row is what it covers
          'text-muted-foreground -mr-2 cursor-pointer after:absolute after:inset-0 focus-visible:ring-2',
          ROW_DETAILS_CLASS,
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
