/**
 * Focus Board
 *
 * What to work on now: the repositories that are on a board or got a stage,
 * in four columns. A card is moved by its handle or by the button for its
 * next step, and `Now` warns above five.
 */

'use client'

import {
  DndContext,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import Link from 'next/link'
import { memo, useCallback, useMemo, useRef } from 'react'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { useOffPageIds } from '@/components/PageSwitches'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants/routes'
import {
  FOCUS_COLUMNS,
  isOnFocusBoard,
  NOW_LIMIT,
  readFocusColumn,
  readStageAfterDrop,
  type FocusColumnName,
} from '@/lib/portfolio/focus-board'
import { isNamed } from '@/lib/portfolio/is-named'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import {
  priorities,
  type PortfolioRepository,
  type Stage,
} from '@/lib/portfolio/model'
import {
  REPOSITORY_SORTS,
  searchRepositories,
  sortRepositories,
} from '@/lib/portfolio/search'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import {
  OwnElementKeyboardSensor,
  OwnElementMouseSensor,
  OwnElementTouchSensor,
} from '@/lib/utils/own-element-sensors'

import { ArchivedRepositories } from './ArchivedRepositories'
import { CompareBar } from './CompareBar'
import { DraggedFocusCard } from './DraggedFocusCard'
import {
  findColumnUnderCard,
  FOCUS_ANNOUNCEMENTS,
  FOCUS_DRAG_INSTRUCTIONS,
  FOCUS_KEYBOARD_CODES,
  moveToNextColumn,
} from './focus-board-drag'
import { FocusBoardHeader } from './FocusBoardHeader'
import { FocusColumn } from './FocusColumn'
import { PriorityFilterSelect } from './PriorityFilterSelect'
import { RepositoryDetailsPanel } from './RepositoryDetailsPanel'
import { RepositorySearchField } from './RepositorySearchField'
import { RepositorySortSelect } from './RepositorySortSelect'
import { UncountedNotice } from './UncountedNotice'
import { useAddressParams } from './useAddressParams'
import { useCompare } from './useCompare'
import { useFocusFollowsCard } from './useFocusFollowsCard'
import { usePortfolio } from './usePortfolio'
import { useRefreshWhenOutdated } from './useRefreshWhenOutdated'
import { useV1DoneOffer } from './useV1DoneOffer'

/** Travel that tells a drag from a press on the handle. */
const DRAG_START = { activationConstraint: { distance: 6 } }

interface FocusBoardProps {
  /** What {@link loadPortfolio} returned for {@link isOnFocusBoard}. */
  portfolio: Portfolio
  /** Cards on a board whose repository GitHub did not return. */
  leftOutCount: number
}

/**
 * The page `/focus`.
 *
 * Search (`q`), priority (`priority`), sort (`sort`) and the open repository
 * (`repo`) stand in the address. A move is shown at once and saved behind it
 * ({@link usePortfolio}): a refused one goes back by itself, and nothing else
 * waits for it. The toast of a move to `Shipped` offers "Mark v1 Done"
 * ({@link useV1DoneOffer}).
 *
 * @example
 * <FocusBoard portfolio={load.portfolio} leftOutCount={0} />
 */
export const FocusBoard = memo(function FocusBoard({
  portfolio,
  leftOutCount,
}: FocusBoardProps) {
  const {
    repositories: loadedRepositories,
    isWaitingFor,
    saveChange,
  } = usePortfolio(portfolio)
  useRefreshWhenOutdated(portfolio)
  // One on no board that was put back to Inbox leaves the page
  const repositories = useMemo(
    () => loadedRepositories.filter(isOnFocusBoard),
    [loadedRepositories],
  )

  const [params, changeParams] = useAddressParams()
  const isInboxOn = !useOffPageIds().includes('inbox')
  const searchText = params.get('q') ?? ''
  const sortId =
    REPOSITORY_SORTS.find(({ id }) => id === params.get('sort'))?.id ??
    'priority'
  const priority =
    priorities.find((known) => known === params.get('priority')) ?? null

  // Only what has a box can be let go
  const comparable = repositories.filter(({ stage }) => stage !== 'Archived')
  const { picked, isFull, setPicked, clearPicked } = useCompare(comparable)
  const pickedIds = picked.map(({ id }) => id)
  const pageRef = useRef<HTMLDivElement>(null)
  const { rememberFocus, forgetFocus, focusCard } = useFocusFollowsCard(
    pageRef,
    repositories,
  )
  /** The control that opened the details. */
  const detailsOpenerRef = useRef<'details' | 'next-action'>('details')

  const matching = useMemo(
    () =>
      sortRepositories(
        searchRepositories(
          priority
            ? repositories.filter((other) => other.priority === priority)
            : repositories,
          searchText,
        ),
        sortId,
      ),
    [repositories, priority, searchText, sortId],
  )
  const requestedName = params.get('repo') ?? ''
  const openRepository = loadedRepositories.find((repository) =>
    isNamed(repository, requestedName),
  )
  const countInColumn = (columnName: FocusColumnName): number =>
    repositories.filter(({ stage }) => readFocusColumn(stage) === columnName)
      .length
  const overLimit = countInColumn('Now') - NOW_LIMIT

  const offerV1Done = useV1DoneOffer()
  const moveToStage = useCallback(
    (repository: PortfolioRepository, stage: Stage): void =>
      void saveChange(
        [repository],
        { stage },
        stage === 'Done' ? offerV1Done(repository) : undefined,
      ),
    [saveChange, offerV1Done],
  )

  const openDetails = useCallback(
    (repository: PortfolioRepository): void => {
      detailsOpenerRef.current =
        document.activeElement?.getAttribute('data-card-control') ===
        'next-action'
          ? 'next-action'
          : 'details'
      changeParams({ repo: repository.fullName })
    },
    [changeParams],
  )

  const sensors = useSensors(
    useSensor(OwnElementMouseSensor, DRAG_START),
    // No delay: the handle has nothing else a finger could want
    useSensor(OwnElementTouchSensor, DRAG_START),
    useSensor(OwnElementKeyboardSensor, {
      coordinateGetter: moveToNextColumn,
      keyboardCodes: FOCUS_KEYBOARD_CODES,
      // The next key can come before a smooth scroll has reached the column
      scrollBehavior: 'auto',
    }),
  )

  const dropCard = ({ active, over }: DragEndEvent): void => {
    const repository = repositories.find(({ id }) => id === active.id)
    const column = FOCUS_COLUMNS.find(({ name }) => name === over?.id)
    if (!repository || !column) return
    const stage = readStageAfterDrop(repository.stage, column.name)
    if (stage) moveToStage(repository, stage)
  }

  /** Escape puts the card back: a page that scrolled to a column goes back too. */
  const showCardAgain = ({ active }: DragCancelEvent): void => {
    const handle = document.activeElement
    // Unless the focus went elsewhere, which cancels a drag as well
    if (handle?.getAttribute('data-card-control') !== 'handle') return
    focusCard(Number(active.id), 'handle')
  }

  const cardProps = {
    isCompareFull: isFull,
    onPickedChange: setPicked,
    onStageChange: moveToStage,
    onOpenDetails: openDetails,
  }

  return (
    <DndContext
      // Without an id dnd-kit counts its descriptions, and the server and the
      // browser count differently
      id="focus-board"
      sensors={sensors}
      collisionDetection={findColumnUnderCard}
      accessibility={{
        announcements: FOCUS_ANNOUNCEMENTS,
        screenReaderInstructions: { draggable: FOCUS_DRAG_INSTRUCTIONS },
        // useFocusFollowsCard does. dnd-kit would take the focus back from the
        // field that ended the drag
        restoreFocus: false,
      }}
      onDragEnd={dropCard}
      onDragCancel={showCardAgain}
    >
      <div
        ref={pageRef}
        onFocus={rememberFocus}
        onBlur={forgetFocus}
        className={`@container ${PAGE_FRAME_CLASS}`}
      >
        <FocusBoardHeader />

        <div className="flex flex-wrap items-center gap-2 pb-4">
          <RepositorySearchField
            searchText={searchText}
            onSearchTextChange={(text) =>
              changeParams({ q: text }, { isTyping: true })
            }
          />
          <PriorityFilterSelect
            priority={priority}
            onPriorityChange={(chosen) =>
              changeParams({ priority: chosen ?? '' })
            }
          />
          <RepositorySortSelect
            sortId={sortId}
            onSortChange={(chosen) =>
              changeParams({ sort: chosen === 'priority' ? '' : chosen })
            }
          />
        </div>

        {/* On the page from the start, so a screen reader hears it */}
        <div role="status">
          {overLimit > 0 && (
            <p className="text-warning mb-4 text-sm font-medium">
              Now is {overLimit} over the limit. Move{' '}
              {overLimit === 1 ? '1 repository' : `${overLimit} repositories`}{' '}
              to Waiting or Later.
            </p>
          )}
        </div>

        <UncountedNotice repositories={repositories} />

        {repositories.length === 0 ? (
          <div className="space-y-4 rounded-xl border px-4 py-14 text-center">
            <p>
              No repository has a stage yet or stands on a board.{' '}
              {isInboxOn
                ? 'Give one a stage first.'
                : 'Add one to a board first.'}
            </p>
            {isInboxOn && (
              <Button asChild variant="outline">
                <Link href={ROUTES.INBOX}>Open Repository Inbox</Link>
              </Button>
            )}
          </div>
        ) : (
          <div
            data-onboarding="columns"
            className="grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-4"
          >
            {FOCUS_COLUMNS.map(({ name }) => (
              <FocusColumn
                key={name}
                name={name}
                repositories={matching.filter(
                  ({ stage }) => readFocusColumn(stage) === name,
                )}
                totalCount={countInColumn(name)}
                isWaiting={isWaitingFor(sortId)}
                pickedIds={pickedIds}
                {...cardProps}
              />
            ))}
          </div>
        )}

        <ArchivedRepositories
          repositories={matching.filter(({ stage }) => stage === 'Archived')}
          onOpenDetails={openDetails}
        />
        {leftOutCount > 0 && (
          <p className="text-muted-foreground mt-6 text-sm">
            {leftOutCount === 1
              ? '1 card on your boards is not here: GitHub did not return its repository.'
              : `${leftOutCount} cards on your boards are not here: GitHub did not return their repositories.`}
          </p>
        )}
        <CompareBar picked={picked} onClear={clearPicked} />
      </div>

      <DraggedFocusCard
        repositories={repositories}
        pickedIds={pickedIds}
        {...cardProps}
      />

      {openRepository && (
        <RepositoryDetailsPanel
          key={openRepository.id}
          repository={openRepository}
          saveChange={saveChange}
          onStageChange={(stage) => moveToStage(openRepository, stage)}
          onClose={() => changeParams({ repo: '' })}
          onReturnFocus={() =>
            focusCard(openRepository.id, detailsOpenerRef.current)
          }
        />
      )}
    </DndContext>
  )
}, areServerRenderedPropsEqual)
