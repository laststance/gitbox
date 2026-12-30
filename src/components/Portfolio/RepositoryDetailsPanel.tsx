/**
 * Repository Details Panel
 *
 * One repository in full, at the right edge of the page: its stage, how it is
 * doing, the way to GitHub and to its card, the next action, and what its
 * card keeps about it. On a phone it covers the page.
 */

'use client'

import { ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import { Fragment, memo, useRef, useState, type ReactNode } from 'react'

import { LocalDate } from '@/components/LocalDate'
import { useMockPage } from '@/components/Onboarding/mock-page-context'
import { OnboardingFocusBranch } from '@/components/Onboarding/OnboardingFocusBranch'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { findPresetByValue } from '@/lib/constants/link-presets'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import type { V1Plan } from '@/lib/models/domain'
import { findWebsiteUrl } from '@/lib/portfolio/find-website-url'
import { describeLastPush, listSignals } from '@/lib/portfolio/health'
import type {
  PortfolioChange,
  PortfolioRepository,
  Stage,
} from '@/lib/portfolio/model'
import { linkedCardHref } from '@/lib/utils/linked-card'

import { CiText, LastHumanCommitText } from './DefaultBranchTexts'
import { NextActionForm, type NextActionDraft } from './NextActionForm'
import { OpenWorkText } from './OpenWorkText'
import { RepositoryHealth } from './RepositoryHealth'
import { StageSelect } from './StageSelect'
import type { SaveChange } from './usePortfolio'
import { describeV1Plan, V1PlanSteps } from './V1PlanSteps'

/** Text that leads somewhere, in the panel. */
const PANEL_LINK_CLASS = `${LINK_TEXT_CLASS} focus-visible:ring-ring inline-flex min-h-6 items-center gap-1 rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11`

/**
 * A link in the sentence about the boards. Inline: a long name takes two lines,
 * and the comma follows its last word. For a finger the padding fills the line.
 */
const BOARD_LINK_CLASS = `${LINK_TEXT_CLASS} focus-visible:ring-ring rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none pointer-coarse:py-3`

interface RepositoryDetailsPanelProps {
  repository: PortfolioRepository
  saveChange: SaveChange
  /**
   * Saves a new stage in place of {@link saveChange}, for a page that does
   * more with it: Focus Board offers "Mark v1 Done" after `Done`.
   */
  onStageChange?: (stage: Stage) => void
  /** Called when the panel has gone: nothing in it was unsaved, or the user said so. */
  onClose: () => void
  /**
   * Puts the keyboard focus back on the page once the panel is gone: Radix
   * knows no control that opened it.
   */
  onReturnFocus: () => void
  /**
   * Called when the panel has opened. `preventDefault` keeps the focus where
   * the page puts it; else it goes to the first control.
   */
  onOpenAutoFocus?: (event: Event) => void
  /** Stands in for the note and the links to read, where they can be edited. */
  memory?: ReactNode
  /** The part "Vigil", on the page of that name: {@link VigilSection}. */
  vigil?: ReactNode
}

/**
 * The details of one repository over the page.
 *
 * Render it with the repository's id as `key` while it is open: the form
 * starts from what is saved then. The stage is saved at once, the next action
 * and the priority with Save. Escape, a press outside and Close ask first
 * while one of those two is not saved, and wait while it is being saved.
 *
 * Rendered by {@link RepositoryInbox}, {@link FocusBoard},
 * {@link ProjectCockpit} and {@link VigilPage}.
 *
 * @example
 * {openRepository && (
 *   <RepositoryDetailsPanel
 *     key={openRepository.id}
 *     repository={openRepository}
 *     saveChange={saveChange}
 *     onClose={() => changeParams({ repo: '' })}
 *     onReturnFocus={focusOpener}
 *   />
 * )}
 */
export const RepositoryDetailsPanel = memo(function RepositoryDetailsPanel({
  repository,
  saveChange,
  onStageChange = (stage) => void saveChange([repository], { stage }),
  onClose,
  onReturnFocus,
  onOpenAutoFocus,
  memory,
  vigil,
}: RepositoryDetailsPanelProps) {
  const isMockPage = useMockPage() !== null
  // Only the fields the user touched. The page can get newer data while the
  // panel is open, and a field that still showed the old value would be saved
  const [touched, setTouched] = useState<Partial<NextActionDraft>>({})
  const draft: NextActionDraft = {
    nextAction: repository.nextAction,
    priority: repository.priority,
    ...touched,
  }
  // Counted: Save can be pressed again before the first answer
  const [pendingSaveCount, setPendingSaveCount] = useState(0)
  const isSaving = pendingSaveCount > 0
  const [isAskingToDiscard, setIsAskingToDiscard] = useState(false)
  // Closed, and still on the page until it has slid out
  const [isClosing, setIsClosing] = useState(false)
  const nextActionRef = useRef<HTMLTextAreaElement>(null)
  const edit = toEdit(draft, repository)
  const hasUnsavedEdit = Object.keys(edit).length > 0

  const requestClose = (): void => {
    // A refusal would bring the old values back, and the typed text would be
    // gone with the form. The wait ends after 15 seconds at the latest
    if (isSaving) return
    if (hasUnsavedEdit) setIsAskingToDiscard(true)
    else setIsClosing(true)
  }

  const saveEdit = async (): Promise<void> => {
    // Nothing changed: there is nothing to send
    if (!hasUnsavedEdit) return
    setPendingSaveCount((count) => count + 1)
    await saveChange([repository], edit)
    setPendingSaveCount((count) => count - 1)
  }

  const signals = listSignals(repository)
  const { openWork, defaultBranch } = repository
  const isWorkOpen =
    openWork.status === 'known' && openWork.issues + openWork.pullRequests > 0
  const isCiFailing =
    defaultBranch.status === 'known' && defaultBranch.ci === 'failing'
  const gitHubUrl = `https://github.com/${repository.fullName}`
  const websiteUrl = findWebsiteUrl(repository)

  return (
    <Dialog
      open={!isClosing}
      onOpenChange={(isOpen) => !isOpen && requestClose()}
    >
      <DialogContent
        isCloseDisabled={isSaving}
        className="data-[state=open]:slide-in-from-right-[100%] data-[state=closed]:slide-out-to-right-[100%] data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 top-0 right-0 left-auto h-dvh max-h-none max-w-xl translate-x-0 translate-y-0 content-start gap-6 border-y-0 border-r-0 max-sm:border-l-0 sm:rounded-none"
        onOpenAutoFocus={onOpenAutoFocus}
        // The popover of an onboarding stands outside, and opens and closes
        // the panel itself
        onInteractOutside={(event) => isMockPage && event.preventDefault()}
        onEscapeKeyDown={(event) => {
          // This Escape ends the conversion of an input method
          if (event.isComposing) event.preventDefault()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // Radix asks once the panel is gone. Without a press on Close it is
          // the page that took it away, and nothing is left to close
          if (isClosing) onClose()
          onReturnFocus()
        }}
      >
        <OnboardingFocusBranch />
        <header className="space-y-2 pr-8">
          <DialogTitle className="leading-snug">
            {repository.fullName}
          </DialogTitle>
          <DialogDescription>
            {describeRepository(repository)}
          </DialogDescription>
          {repository.description && (
            <p className="text-sm">{repository.description}</p>
          )}
          <nav
            aria-label="Links of the repository"
            className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
          >
            <OutsideLink href={gitHubUrl}>GitHub</OutsideLink>
            <OutsideLink href={`${gitHubUrl}#readme`}>README</OutsideLink>
            <OutsideLink href={`${gitHubUrl}/issues`}>Issues</OutsideLink>
            <OutsideLink href={`${gitHubUrl}/pulls`}>Pull requests</OutsideLink>
            {websiteUrl && <OutsideLink href={websiteUrl}>Website</OutsideLink>}
          </nav>
        </header>

        <PanelSection title="Stage">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <StageSelect
              label={`Stage of ${repository.fullName}`}
              stage={repository.stage}
              className="w-40"
              onStageChange={onStageChange}
            />
            {repository.cards.length > 0 ? (
              <span className="leading-6 wrap-anywhere pointer-coarse:leading-11">
                {repository.cards.length === 1 ? 'On board' : 'On boards'}{' '}
                {repository.cards.map((card, index) => (
                  <Fragment key={card.id}>
                    {index > 0 && ', '}
                    <Link
                      href={linkedCardHref(card.boardId, card.id)}
                      // The board of an onboarding does not exist
                      prefetch={isMockPage ? false : undefined}
                      // It leaves the page, and an unsaved text would go with it
                      onClick={(event) => {
                        if (!isSaving && !hasUnsavedEdit) return
                        event.preventDefault()
                        requestClose()
                      }}
                      className={BOARD_LINK_CLASS}
                    >
                      {card.boardName}
                    </Link>
                  </Fragment>
                ))}
              </span>
            ) : (
              <span className="text-muted-foreground">On no board</span>
            )}
          </div>
        </PanelSection>

        <PanelSection title="Health">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <RepositoryHealth repository={repository} />
            {/* What asks for something is listed below */}
            {!isWorkOpen && (
              <span className="text-muted-foreground">
                <OpenWorkText openWork={openWork} />
              </span>
            )}
            {!isCiFailing && (
              <span className="text-muted-foreground">
                <CiText defaultBranch={defaultBranch} />
              </span>
            )}
            <span className="text-muted-foreground">
              {describeLastPush(repository.lastPush)}
            </span>
            <span className="text-muted-foreground">
              <LastHumanCommitText defaultBranch={defaultBranch} />
            </span>
          </div>
          {signals.length > 0 && (
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
              {signals.map((signal) => (
                <li key={signal}>{signal}</li>
              ))}
            </ul>
          )}
        </PanelSection>

        {vigil}

        <div className="border-t pt-6">
          <NextActionForm
            nextActionRef={nextActionRef}
            draft={draft}
            saveStatus={
              isSaving ? 'Saving…' : hasUnsavedEdit ? 'Not saved yet' : ''
            }
            onDraftChange={({ nextAction, priority }) =>
              setTouched({
                ...touched,
                ...(nextAction !== draft.nextAction && { nextAction }),
                ...(priority !== draft.priority && { priority }),
              })
            }
            onSave={() => void saveEdit()}
          />
        </div>

        {repository.v1Plan && <V1PlanSection plan={repository.v1Plan} />}

        {memory ?? <SavedMemory repository={repository} />}

        <AlertDialog
          open={isAskingToDiscard}
          onOpenChange={setIsAskingToDiscard}
        >
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              // Keep Editing leads back to the text
              nextActionRef.current?.focus()
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
              <AlertDialogDescription>
                The next action or the priority of {repository.fullName} is not
                saved yet.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep Editing</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => setIsClosing(true)}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              >
                Discard Changes
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
})

/** The fields of the form that differ from what is saved: what Save sends. */
function toEdit(
  draft: NextActionDraft,
  repository: PortfolioRepository,
): PortfolioChange {
  const nextAction = draft.nextAction.trim()
  return {
    ...(nextAction !== repository.nextAction && { nextAction }),
    ...(draft.priority !== repository.priority && { priority: draft.priority }),
  }
}

/** `TypeScript · Private · Fork · Archived on GitHub`. */
function describeRepository(repository: PortfolioRepository): string {
  const { language, visibility } = repository
  return [
    language,
    visibility.charAt(0).toUpperCase() + visibility.slice(1),
    repository.isFork && 'Fork',
    repository.isArchivedOnGitHub && 'Archived on GitHub',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The links and the note of the card, to read. */
const SavedMemory = memo(function SavedMemory({
  repository: { links, note },
}: {
  repository: PortfolioRepository
}) {
  return (
    <>
      {links.length > 0 && (
        <PanelSection title="Links">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {links.map(({ type, url }) => (
              <li key={`${type} ${url}`}>
                <OutsideLink href={url}>
                  {findPresetByValue(type)?.label ?? type}
                </OutsideLink>
              </li>
            ))}
          </ul>
        </PanelSection>
      )}
      {note && (
        <PanelSection title="Note">
          <p className="text-sm whitespace-pre-wrap">{note}</p>
        </PanelSection>
      )}
    </>
  )
})

/**
 * A titled part of the panel, set off by a line. Also rendered by
 * {@link NoteAndLinks} and {@link VigilSection}, which stand in this panel.
 */
export const PanelSection = memo(function PanelSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-3 border-t pt-6">
      <h3 className="text-sm leading-none font-medium">{title}</h3>
      {children}
    </section>
  )
})

/**
 * A link that leaves GitBox, opened beside it. Also rendered by
 * {@link NoteAndLinks} and {@link CockpitCard}.
 */
export const OutsideLink = memo(function OutsideLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={PANEL_LINK_CLASS}
    >
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
    </a>
  )
})

/** The v1 plan to read. It is changed on the card, where its buttons are. */
const V1PlanSection = memo(function V1PlanSection({ plan }: { plan: V1Plan }) {
  return (
    <PanelSection title={`v1 · ${describeV1Plan(plan)}`}>
      <p className="text-sm">{plan.definition}</p>
      <V1PlanSteps steps={plan.steps} />
      {plan.doneAt && (
        <p className="text-muted-foreground text-sm">
          Done on <LocalDate isoDate={plan.doneAt} />
        </p>
      )}
    </PanelSection>
  )
})
