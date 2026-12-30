'use client'

import { Lock, Plus } from 'lucide-react'
import { memo } from 'react'

import {
  CARD_ACTION_CLASS,
  CARD_ACTION_ICON_CLASS,
} from '@/components/Board/card-action-class'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  FOCUS_COLUMNS,
  readFocusColumn,
  readNextStep,
} from '@/lib/portfolio/focus-board'
import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository, Stage } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

import { CiFailingBadge } from './CiFailingBadge'
import { CompareCheckbox } from './CompareCheckbox'
import { OlderHumanCommit } from './DefaultBranchTexts'
import { RepositoryHealth } from './RepositoryHealth'

export interface FocusCardProps {
  repository: PortfolioRepository
  /** Picked for `Compare`. */
  isPicked: boolean
  /** `isFull` of {@link useCompare}. */
  isCompareFull: boolean
  onPickedChange: (repositoryId: number, isPicked: boolean) => void
  onStageChange: (repository: PortfolioRepository, stage: Stage) => void
  onOpenDetails: (repository: PortfolioRepository) => void
}

/**
 * One repository on Focus Board.
 *
 * The whole card opens the details: the button "Details" is stretched over
 * it, under the other controls. {@link DraggableFocusCard} adds the handle,
 * and the copy that follows the pointer is this card too.
 *
 * @example
 * <FocusCard
 *   repository={repository}
 *   isPicked={false}
 *   isCompareFull={false}
 *   onPickedChange={setPicked}
 *   onStageChange={moveToStage}
 *   onOpenDetails={openDetails}
 * />
 */
export const FocusCard = memo(function FocusCard({
  repository,
  isPicked,
  isCompareFull,
  onPickedChange,
  onStageChange,
  onOpenDetails,
}: FocusCardProps) {
  const { fullName, stage, priority, nextAction } = repository
  const nextStep = readNextStep(stage)

  return (
    <div className="bg-card compact:p-3 compact:space-y-2 relative space-y-3 rounded-lg border p-4 text-sm shadow-sm">
      {/* pr-8: the handle stands in the corner */}
      <h3 className="pr-8 wrap-anywhere">
        {/* Before the name: after it the lock could stand alone on a line */}
        {repository.visibility !== 'public' && (
          <Lock
            role="img"
            aria-label={
              repository.visibility === 'internal' ? 'Internal' : 'Private'
            }
            className="text-muted-foreground mr-1.5 inline size-3.5 align-[-0.125em]"
          />
        )}
        <span className="text-muted-foreground">{repository.owner}/</span>
        <span className="font-medium">{repository.name}</span>
      </h3>

      {nextAction ? (
        <p className="wrap-anywhere">
          <span className="text-muted-foreground">Next: </span>
          {nextAction}
        </p>
      ) : (
        <button
          type="button"
          data-card-control="next-action"
          aria-label={`Set next action of ${fullName}`}
          className={cn(CARD_ACTION_CLASS, CARD_CONTROL_CLASS)}
          onClick={() => onOpenDetails(repository)}
        >
          <Plus className={CARD_ACTION_ICON_CLASS} aria-hidden />
          Set next action
        </button>
      )}

      <div className="text-muted-foreground space-y-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RepositoryHealth repository={repository} />
          <CiFailingBadge defaultBranch={repository.defaultBranch} />
          <span className="whitespace-nowrap">
            {describeLastPush(repository.lastPush)}
          </span>
          <OlderHumanCommit repository={repository} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {!isStageOfItsColumn(stage) && (
            <Badge variant="outline" className="font-normal">
              <span className="sr-only">Stage: </span>
              {stage}
            </Badge>
          )}
          <span
            className={cn(
              'whitespace-nowrap',
              priority === 'High' && 'text-foreground font-medium',
            )}
          >
            {priority} priority
          </span>
          {repository.cards.length === 0 && (
            <span className="whitespace-nowrap">On no board</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className={CARD_CONTROL_CLASS}>
          <CompareCheckbox
            repository={repository}
            isPicked={isPicked}
            isFull={isCompareFull}
            onPickedChange={onPickedChange}
          />
        </div>
        <button
          type="button"
          data-card-control="details"
          aria-label={`Details of ${fullName}`}
          // Not `relative`: the card is what it covers
          className="hover:text-foreground text-muted-foreground after:ring-ring min-h-8 scroll-mt-16 scroll-mb-24 text-xs font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 pointer-coarse:min-h-11"
          onClick={() => onOpenDetails(repository)}
        >
          Details
        </button>
        <Button
          size="sm"
          variant="secondary"
          data-card-control="next-step"
          aria-label={`${nextStep.label} ${fullName}`}
          className={cn(CARD_CONTROL_CLASS, 'ml-auto pointer-coarse:h-11')}
          // The card leaves with the first click. The second click of a
          // double-click meets the next card, and Enter that is held down the
          // next step of this one
          onClick={(event) => {
            if (event.detail <= 1) onStageChange(repository, nextStep.stage)
          }}
          onKeyDown={(event) => {
            if (event.repeat) event.preventDefault()
          }}
        >
          {nextStep.label}
        </Button>
      </div>
    </div>
  )
})

/**
 * Lies over the stretched "Details". A control that gets the focus stops
 * below the name of the column and above {@link CompareBar}, which both stay
 * in sight.
 */
const CARD_CONTROL_CLASS = 'relative z-10 scroll-mt-16 scroll-mb-24'

/** Whether the column says the stage already: `Active` in Now, not `Polish`. */
function isStageOfItsColumn(stage: Stage): boolean {
  const columnName = readFocusColumn(stage)
  return FOCUS_COLUMNS.some(
    ({ name, stageAfterDrop }) =>
      name === columnName && stageAfterDrop === stage,
  )
}
