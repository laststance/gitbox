'use client'

import { Lock } from 'lucide-react'
import { memo } from 'react'

import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { findDeploymentUrl } from '@/lib/portfolio/find-deployment-url'
import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository, Stage } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'
import { readV1State } from '@/lib/utils/read-v1-state'

import { AddButton } from './AddButton'
import { CiFailingBadge } from './CiFailingBadge'
import { COCKPIT_CARD_CLASS } from './CockpitLayout'
import { CompareCheckbox } from './CompareCheckbox'
import { OlderHumanCommit } from './DefaultBranchTexts'
import { OpenWorkText } from './OpenWorkText'
import { OutsideLink } from './RepositoryDetailsPanel'
import { RepositoryHealth } from './RepositoryHealth'
import { StageSelect } from './StageSelect'
import { describeV1Plan, V1PlanSteps } from './V1PlanSteps'

/** Room for the bar of `Compare` below a control that gets the focus. */
const ABOVE_BAR_CLASS = 'scroll-mt-4 scroll-mb-24'

/** Where the details open: at the top, or at what was pressed on the card. */
export type DetailsStart = 'details' | 'next-action' | 'note'

interface CockpitCardProps {
  repository: PortfolioRepository
  /** Picked for `Compare`. */
  isPicked: boolean
  /** `isFull` of {@link useCompare}. */
  isCompareFull: boolean
  onPickedChange: (repositoryId: number, isPicked: boolean) => void
  onStageChange: (repository: PortfolioRepository, stage: Stage) => void
  onOpenDetails: (repository: PortfolioRepository, start: DetailsStart) => void
  /** Opens the note dialog. Gets the pressed button, which takes the focus back. */
  onOpenNote: (cardId: string, opener: HTMLElement) => void
}

/**
 * One repository of Project Cockpit: what to do next, how it is doing, and the
 * ways out to GitHub, its deployment and its note.
 *
 * The whole card opens the details: a button is stretched over it, under the
 * other controls. {@link ProjectCockpit} finds a card by
 * `data-repository-id` and its controls by `data-row-control`.
 *
 * @example
 * <CockpitCard
 *   repository={repository}
 *   isPicked={false}
 *   isCompareFull={false}
 *   onPickedChange={setPicked}
 *   onStageChange={moveToStage}
 *   onOpenDetails={openDetails}
 *   onOpenNote={openNote}
 * />
 */
export const CockpitCard = memo(function CockpitCard({
  repository,
  isPicked,
  isCompareFull,
  onPickedChange,
  onStageChange,
  onOpenDetails,
  onOpenNote,
}: CockpitCardProps) {
  const { fullName, visibility, nextAction, v1Plan, cards, links } = repository
  // Its note is one, whichever card it is opened from
  const [card] = cards
  const deploymentUrl = findDeploymentUrl(repository)
  // Read after the words of a control: a page has one of each per card
  const ofRepository = <span className="sr-only"> of {fullName}</span>

  return (
    <li
      data-repository-id={repository.id}
      className={cn(COCKPIT_CARD_CLASS, 'relative')}
    >
      {/* First on the card for the Tab key, and stretched over it: what can be
          pressed besides stands above it (z-10) */}
      <button
        type="button"
        data-row-control="details"
        aria-label={`Details of ${fullName}`}
        className={cn(
          ABOVE_BAR_CLASS,
          'peer focus-visible:ring-ring absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none',
        )}
        onClick={() => onOpenDetails(repository, 'details')}
      />
      <div className="flex items-start justify-between gap-3 peer-hover:[&_h2]:underline">
        <h2 className="min-w-0 wrap-anywhere underline-offset-4">
          {/* Before the name, as on GitHub: after it, a name that fills the
              line leaves the lock alone on the next one */}
          {visibility !== 'public' && (
            <Lock
              role="img"
              aria-label={visibility === 'internal' ? 'Internal' : 'Private'}
              className="text-muted-foreground mr-1.5 inline size-3.5 align-[-0.125em]"
            />
          )}
          <span className="text-muted-foreground">{repository.owner}/</span>
          <span className="font-medium">{repository.name}</span>
        </h2>
        <RepositoryHealth repository={repository} />
      </div>

      <div className="bg-column compact:p-2 space-y-1 rounded-md p-3">
        <p className="text-muted-foreground text-xs">
          Next action · {repository.priority} priority
        </p>
        {nextAction ? (
          <p className="wrap-anywhere">{nextAction}</p>
        ) : (
          <AddButton
            data-row-control="next-action"
            className={cn(ABOVE_BAR_CLASS, 'relative z-10')}
            onClick={() => onOpenDetails(repository, 'next-action')}
          >
            Set next action{ofRepository}
          </AddButton>
        )}
      </div>

      {v1Plan && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">
            v1 · {describeV1Plan(v1Plan)}
          </p>
          {/* Done: all of them are, as on the card of the board */}
          {readV1State(v1Plan) !== 'done' && (
            <V1PlanSteps steps={v1Plan.steps} />
          )}
        </div>
      )}

      <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <CiFailingBadge defaultBranch={repository.defaultBranch} />
        <OpenWorkText openWork={repository.openWork} />
        <span className="whitespace-nowrap">
          {describeLastPush(repository.lastPush)}
        </span>
        <OlderHumanCommit repository={repository} />
      </div>

      {/* The room between the controls belongs to the button below */}
      <div className="pointer-events-none z-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 *:pointer-events-auto">
        <StageSelect
          data-row-control="stage"
          label={`Stage of ${fullName}`}
          stage={repository.stage}
          className={cn('w-36', ABOVE_BAR_CLASS)}
          onStageChange={(stage) => onStageChange(repository, stage)}
        />
        <CompareCheckbox
          repository={repository}
          isPicked={isPicked}
          isFull={isCompareFull}
          onPickedChange={onPickedChange}
        />
      </div>

      <div className="pointer-events-none z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2 *:pointer-events-auto">
        {/* Two entries of the line in one box, which the onboarding points at.
            pointer-events-none!: the row gives its entries the pointer */}
        <div
          data-onboarding="outside-links"
          className="pointer-events-none! flex flex-wrap items-center gap-x-4 gap-y-1 *:pointer-events-auto"
        >
          <OutsideLink href={`https://github.com/${fullName}`}>
            <span>GitHub{ofRepository}</span>
          </OutsideLink>
          {deploymentUrl ? (
            <OutsideLink href={deploymentUrl}>
              <span>Deploy{ofRepository}</span>
            </OutsideLink>
          ) : (
            card && (
              <AddButton
                className={ABOVE_BAR_CLASS}
                onClick={(event) => onOpenNote(card.id, event.currentTarget)}
              >
                Add deploy{ofRepository}
              </AddButton>
            )
          )}
        </div>
        <button
          type="button"
          data-row-control="note"
          className={cn(
            LINK_TEXT_CLASS,
            ABOVE_BAR_CLASS,
            'focus-visible:ring-ring min-h-6 rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11',
          )}
          onClick={() => onOpenDetails(repository, 'note')}
        >
          Note &amp; links ({links.length}){ofRepository}
        </button>
      </div>
    </li>
  )
})
