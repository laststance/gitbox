/**
 * Repository Inbox
 *
 * Every repository of the user on GitHub, on a board or not, with the stage
 * the user gives it. Views, search and filters narrow the list, and a stage
 * can be given to one repository or to all that match.
 */

'use client'

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import {
  MAX_REPOSITORIES_PER_SAVE,
  type PortfolioRepository,
  type Stage,
} from '@/lib/portfolio/model'
import {
  REPOSITORY_SORTS,
  searchRepositories,
  sortRepositories,
} from '@/lib/portfolio/search'
import {
  GITHUB_FILTERS,
  INBOX_VIEWS,
  isInView,
  needsOpenWork,
  passesFilter,
  STAGE_FILTERS,
  type InboxFilterId,
} from '@/lib/portfolio/views'
import { cn } from '@/lib/utils'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { isHTMLElement } from '@/lib/utils/dom'
import { reloadPage } from '@/lib/utils/reload-page'

import { InboxFilterSelect } from './InboxFilterSelect'
import { CHECKBOX_FOCUS_CLASS } from './repository-row-layout'
import { RepositoryDetailsPanel } from './RepositoryDetailsPanel'
import { RepositoryRow } from './RepositoryRow'
import { RepositoryRowSkeletons } from './RepositoryRowSkeletons'
import { RepositorySearchField } from './RepositorySearchField'
import { RepositorySortSelect } from './RepositorySortSelect'
import { findRowIndex, focusRowControl } from './row-focus'
import { StageSelect } from './StageSelect'
import { useAddressParams } from './useAddressParams'
import { usePortfolio } from './usePortfolio'

/** Rows at first, and rows that each "Show more" adds. */
const ROWS_PER_PAGE = 50

const NO_IDS: ReadonlySet<number> = new Set()

interface RepositoryInboxProps {
  /** Every repository of the catalog, from {@link loadPortfolio}. */
  portfolio: Portfolio
}

/**
 * The page `/inbox`.
 *
 * View (`view`), search (`q`), filter (`filter`), sort (`sort`) and the open
 * repository (`repo`) stand in the address. A selection belongs to the view,
 * the search and the filter it was made in: with another one it is empty.
 *
 * @example
 * <RepositoryInbox portfolio={load.portfolio} />
 */
export const RepositoryInbox = memo(function RepositoryInbox({
  portfolio,
}: RepositoryInboxProps) {
  const { repositories, isLoadingOpenWork, saveChange } =
    usePortfolio(portfolio)
  const [params, changeParams] = useAddressParams()
  const viewId = findId(INBOX_VIEWS, params.get('view')) ?? 'inbox'
  const filterId =
    findId([...GITHUB_FILTERS, ...STAGE_FILTERS], params.get('filter')) ??
    'none'
  const sortId =
    findId(REPOSITORY_SORTS, params.get('sort')) ?? 'recently-pushed'
  const searchText = params.get('q') ?? ''

  // What the selection and the number of rows belong to. Another list starts
  // with neither, also when Back or a link brought it: both are reset while
  // rendering, so no frame shows the old ones
  const scope = JSON.stringify([viewId, filterId, searchText])
  const [selection, setSelection] = useState({ scope, ids: NO_IDS })
  if (selection.scope !== scope) setSelection({ scope, ids: NO_IDS })
  const selectedIds = selection.ids
  const listScope = `${scope} ${sortId}`
  const [rows, setRows] = useState({ listScope, count: ROWS_PER_PAGE })
  if (rows.listScope !== listScope) {
    setRows({ listScope, count: ROWS_PER_PAGE })
  }
  const shownRowCount = rows.count

  const pageRef = useRef<HTMLDivElement>(null)
  const activeViewRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selectAllRef = useRef<HTMLButtonElement>(null)
  const showAllRef = useRef<HTMLButtonElement>(null)
  /** Where the row stood whose details are open. */
  const openedRowIndexRef = useRef(0)

  // The rows are not guessed while what they depend on is on its way
  const isWaitingForOpenWork =
    isLoadingOpenWork && [viewId, filterId, sortId].some(needsOpenWork)
  const matching = useMemo(
    () =>
      isWaitingForOpenWork
        ? []
        : sortRepositories(
            searchRepositories(
              repositories.filter(
                (repository) =>
                  isInView(repository, viewId) &&
                  passesFilter(repository, filterId),
              ),
              searchText,
            ),
            sortId,
          ),
    [repositories, isWaitingForOpenWork, viewId, filterId, searchText, sortId],
  )
  const selected = matching.filter(({ id }) => selectedIds.has(id))
  const openRepository = repositories.find(
    ({ fullName }) => fullName === params.get('repo'),
  )
  const uncountedCount = repositories.filter(
    ({ openWork }) => openWork.status === 'unavailable',
  ).length

  // On a phone the strip of the views is wider than the screen, and the chosen
  // one can lie outside, also when the address chose it
  useEffect(() => {
    activeViewRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [viewId])

  /** Where the focus goes when what had it is gone, and no row takes it. */
  const focusBar = useCallback((): void => {
    if (!selectAllRef.current?.disabled) {
      selectAllRef.current?.focus()
      return
    }
    // A list without rows has nothing to select: its button leads to one.
    // While it waits for the counts it has no button either
    const search = pageRef.current?.querySelector('input[type="search"]')
    if (showAllRef.current) showAllRef.current.focus()
    else if (isHTMLElement(search)) search.focus()
  }, [])

  const setSelectedIds = useCallback(
    (update: (ids: ReadonlySet<number>) => ReadonlySet<number>): void =>
      setSelection((previous) => ({
        ...previous,
        ids: update(previous.ids),
      })),
    [],
  )

  const selectRepository = useCallback(
    (repositoryId: number, isSelected: boolean): void =>
      setSelectedIds((ids) => {
        const next = new Set(ids)
        // Another order can bring a row that "Select all" had to leave out
        const isFull = next.size >= MAX_REPOSITORIES_PER_SAVE
        if (!isSelected) next.delete(repositoryId)
        else if (!isFull) next.add(repositoryId)
        return next
      }),
    [setSelectedIds],
  )

  const moveToStage = useCallback(
    (repository: PortfolioRepository, stage: Stage): void => {
      const rowIndex = findRowIndex(listRef.current, repository.id)
      // flushSync: whether the row is still there is known after the change
      flushSync(() => void saveChange([repository], { stage }))
      if (findRowIndex(listRef.current, repository.id) !== -1) return
      if (!focusRowControl(listRef.current, rowIndex, 'stage')) focusBar()
    },
    [saveChange, focusBar],
  )

  const openDetails = useCallback(
    (repository: PortfolioRepository): void => {
      openedRowIndexRef.current = findRowIndex(listRef.current, repository.id)
      changeParams({ repo: repository.fullName })
    },
    [changeParams],
  )

  /**
   * Draws a change that can take the controls of the selection away, and with
   * them the focus.
   */
  const drawKeepingFocus = (change: () => void): void => {
    flushSync(change)
    if (document.activeElement === document.body) focusBar()
  }

  const moveSelectionToStage = async (stage: Stage): Promise<void> => {
    const movedIds = new Set(selected.map(({ id }) => id))
    let isStored = Promise.resolve(false)
    // The rows may leave the view now, and the selection is empty with them
    drawKeepingFocus(() => {
      isStored = saveChange(selected, { stage })
    })
    // After a refusal the selection is still there, to try again
    if (!(await isStored)) return
    // A selection made in another view meanwhile stays as it is
    drawKeepingFocus(() =>
      setSelection((previous) =>
        previous.scope === scope
          ? {
              scope,
              ids: new Set([...previous.ids].filter((id) => !movedIds.has(id))),
            }
          : previous,
      ),
    )
  }

  const clearSelection = (): void =>
    drawKeepingFocus(() => setSelectedIds(() => NO_IDS))

  const showMoreRows = (): void => {
    flushSync(() =>
      setRows({ listScope, count: shownRowCount + ROWS_PER_PAGE }),
    )
    // The first new row stands where the button was
    focusRowControl(listRef.current, shownRowCount, 'details')
  }

  const showAllRepositories = (): void => {
    flushSync(() => changeParams({ view: 'all', q: '', filter: '' }))
    focusBar()
  }

  const inboxCount = repositories.filter(
    ({ stage }) => stage === 'Inbox',
  ).length

  return (
    <div ref={pageRef} className="@container container mx-auto px-4 py-8">
      <InboxHeader
        repositoryCount={repositories.length}
        inboxCount={inboxCount}
      />

      {/* A strip that scrolls sideways where the seven do not fit. The ring
          of a focused view is drawn inside it: the strip cuts off the rest */}
      <nav
        aria-label="Views"
        className="mt-6 flex gap-1 overflow-x-auto border-b"
      >
        {INBOX_VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            ref={id === viewId ? activeViewRef : undefined}
            aria-pressed={id === viewId}
            onClick={() =>
              changeParams({
                view: id === 'inbox' ? '' : id,
                filter: '',
                q: '',
              })
            }
            className="text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground focus-visible:ring-ring rounded-t-sm border-b-2 border-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset pointer-coarse:py-3"
          >
            {label}{' '}
            <span className="ml-0.5 text-xs font-normal tabular-nums">
              {isLoadingOpenWork && needsOpenWork(id) ? (
                <>
                  <span aria-hidden>…</span>
                  <span className="sr-only">Loading counts…</span>
                </>
              ) : (
                repositories.filter((repository) => isInView(repository, id))
                  .length
              )}
            </span>
          </button>
        ))}
      </nav>

      <div className="flex flex-wrap items-center gap-2 py-4">
        <RepositorySearchField
          searchText={searchText}
          onSearchTextChange={(text) =>
            changeParams({ q: text }, { isTyping: true })
          }
        />
        <InboxFilterSelect
          filterId={filterId}
          onFilterChange={(chosen) => changeParams(toFilterParams(chosen))}
        />
        <RepositorySortSelect
          sortId={sortId}
          onSortChange={(chosen) =>
            changeParams({ sort: chosen === 'recently-pushed' ? '' : chosen })
          }
        />
      </div>

      {uncountedCount > 0 && (
        <p role="status" className="text-muted-foreground mb-4 text-sm">
          Counts unavailable for {uncountedCount.toLocaleString('en-US')}{' '}
          {uncountedCount === 1 ? 'repository' : 'repositories'}.{' '}
          <Button
            variant="link"
            className="h-auto p-0 pointer-coarse:h-11"
            onClick={reloadPage}
          >
            Reload page
          </Button>
        </p>
      )}

      <div className="bg-card rounded-lg border">
        <div className="bg-card sticky top-0 z-20 flex min-h-[53px] items-center gap-x-3 rounded-t-lg border-b px-4 py-2 text-sm @4xl:gap-x-4 pointer-coarse:min-h-[61px]">
          <Checkbox
            ref={selectAllRef}
            className={CHECKBOX_FOCUS_CLASS}
            aria-label="Select all matching repositories"
            checked={readSelectAllState(selected.length, matching.length)}
            disabled={matching.length === 0}
            onCheckedChange={(checked) =>
              setSelectedIds(() =>
                checked === true
                  ? new Set(
                      matching
                        .slice(0, MAX_REPOSITORIES_PER_SAVE)
                        .map(({ id }) => id),
                    )
                  : NO_IDS,
              )
            }
          />
          {/* As high with a selection as without, so the rows below stay where
              they are. On a phone the menu says how many are selected */}
          <p
            role="status"
            className={cn(
              'whitespace-nowrap tabular-nums',
              selected.length > 0 && '@max-md:sr-only',
            )}
          >
            {isWaitingForOpenWork
              ? 'Loading counts…'
              : describeList(selected.length, matching.length)}
          </p>
          {selected.length > 0 && (
            <>
              <StageSelect
                label="Move selected to"
                placeholder={`Move ${selected.length.toLocaleString('en-US')} to…`}
                stage={null}
                className="w-44 @max-md:flex-1"
                onStageChange={(stage) => void moveSelectionToStage(stage)}
              />
              <Button
                variant="ghost"
                size="sm"
                className="pointer-coarse:h-11"
                onClick={clearSelection}
              >
                Clear
              </Button>
            </>
          )}
        </div>

        {isWaitingForOpenWork ? (
          <ul className="divide-y">
            <RepositoryRowSkeletons />
          </ul>
        ) : (
          <ul ref={listRef} aria-label="Repositories" className="divide-y">
            {matching.slice(0, shownRowCount).map((repository) => (
              <RepositoryRow
                key={repository.id}
                repository={repository}
                isSelected={selectedIds.has(repository.id)}
                onSelectedChange={selectRepository}
                onStageChange={moveToStage}
                onOpenDetails={openDetails}
              />
            ))}
          </ul>
        )}

        {!isWaitingForOpenWork && matching.length === 0 && (
          <EmptyList
            message={describeEmptyList(
              repositories.length,
              viewId === 'inbox' && inboxCount === 0,
            )}
            onShowAll={repositories.length > 0 ? showAllRepositories : null}
            showAllRef={showAllRef}
          />
        )}
      </div>

      {matching.length > shownRowCount && (
        <div className="flex justify-center py-6">
          <Button variant="outline" onClick={showMoreRows}>
            Show {Math.min(ROWS_PER_PAGE, matching.length - shownRowCount)} more
          </Button>
        </div>
      )}

      {openRepository && (
        <RepositoryDetailsPanel
          key={openRepository.id}
          repository={openRepository}
          saveChange={saveChange}
          onClose={() => changeParams({ repo: '' })}
          onReturnFocus={() => {
            const rowIndex = findRowIndex(listRef.current, openRepository.id)
            // Its row may have left the view with a new stage
            const isOnRow = focusRowControl(
              listRef.current,
              rowIndex === -1 ? openedRowIndexRef.current : rowIndex,
              'details',
            )
            if (!isOnRow) focusBar()
          }}
        />
      )}
    </div>
  )
}, areServerRenderedPropsEqual)

/** Title of the page, and how many repositories have a stage already. */
const InboxHeader = memo(function InboxHeader({
  repositoryCount,
  inboxCount,
}: {
  repositoryCount: number
  inboxCount: number
}) {
  const decidedCount = repositoryCount - inboxCount
  const progressText = `${decidedCount.toLocaleString('en-US')} of ${repositoryCount.toLocaleString('en-US')} out of Inbox`

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold">Repository Inbox</h1>
        {/* One line on a phone too */}
        <p className="text-muted-foreground mt-2 @max-lg:mt-1 @max-lg:text-sm">
          Decide what to work on, keep or set aside.
        </p>
      </div>
      <div className="w-56 space-y-2 text-sm @max-lg:w-full">
        <p className="tabular-nums">{progressText}</p>
        <div
          role="progressbar"
          aria-label="Repositories out of Inbox"
          aria-valuemin={0}
          aria-valuemax={repositoryCount}
          aria-valuenow={decidedCount}
          aria-valuetext={progressText}
          className="bg-muted h-1.5 overflow-hidden rounded-full"
        >
          {/* The link color: the primary color is below 3:1 on this track in
              five themes */}
          <div
            className="bg-link h-full rounded-full transition-[width]"
            style={{
              width: `${(decidedCount / Math.max(1, repositoryCount)) * 100}%`,
            }}
          />
        </div>
      </div>
    </header>
  )
})

/** Says why the list is empty, and leads to one that is not. */
const EmptyList = memo(function EmptyList({
  message,
  onShowAll,
  showAllRef,
}: {
  message: string
  /** `null` when there is no repository at all. */
  onShowAll: (() => void) | null
  showAllRef: Ref<HTMLButtonElement>
}) {
  return (
    <div className="space-y-4 px-4 py-14 text-center">
      <p>{message}</p>
      {onShowAll && (
        <Button ref={showAllRef} variant="outline" onClick={onShowAll}>
          Show all repositories
        </Button>
      )}
    </div>
  )
})

function describeEmptyList(
  repositoryCount: number,
  isInboxDone: boolean,
): string {
  if (repositoryCount === 0)
    return 'GitHub lists no repository for your account.'
  return isInboxDone
    ? 'Nothing is in Inbox. Every repository has a stage.'
    : 'No repository matches.'
}

/** The id of an entry, or `null` for anything else an address can hold. */
function findId<Id extends string>(
  entries: readonly { id: Id }[],
  id: string | null,
): Id | null {
  return entries.find((entry) => entry.id === id)?.id ?? null
}

/**
 * A stage is a view of its own for the filter: inside the view Inbox no other
 * stage could match.
 */
function toFilterParams(filterId: InboxFilterId): Record<string, string> {
  if (filterId === 'none') return { filter: '' }
  return filterId.startsWith('stage-')
    ? { filter: filterId, view: 'all' }
    : { filter: filterId }
}

/** What the box "Select all" shows for a selection. */
function readSelectAllState(
  selectedCount: number,
  matchingCount: number,
): boolean | 'indeterminate' {
  if (selectedCount === 0) return false
  const selectableCount = Math.min(matchingCount, MAX_REPOSITORIES_PER_SAVE)
  return selectedCount >= selectableCount || 'indeterminate'
}

/** `240 repositories`, `3 selected`, `5,000 selected, the first of 6,200`. */
function describeList(selectedCount: number, matchingCount: number): string {
  const matching = matchingCount.toLocaleString('en-US')
  if (selectedCount === 0) {
    return `${matching} ${matchingCount === 1 ? 'repository' : 'repositories'}`
  }
  const selected = `${selectedCount.toLocaleString('en-US')} selected`
  return selectedCount === MAX_REPOSITORIES_PER_SAVE &&
    matchingCount > MAX_REPOSITORIES_PER_SAVE
    ? `${selected}, the first of ${matching}`
    : selected
}
