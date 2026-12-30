/**
 * Project Cockpit
 *
 * What belongs to one repository in one place: its next action, its note and
 * the services behind it, for every repository that is on a board.
 */

'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { useOffPageIds } from '@/components/PageSwitches'
import { Button } from '@/components/ui/button'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import { ROUTES } from '@/lib/constants/routes'
import {
  COCKPIT_VIEWS,
  isInCockpitView,
  type CockpitViewId,
} from '@/lib/portfolio/cockpit-views'
import { isNamed } from '@/lib/portfolio/is-named'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import {
  findRepositoryOfCard,
  type PortfolioCard,
  type PortfolioRepository,
  type Stage,
} from '@/lib/portfolio/model'
import {
  matchesSearch,
  REPOSITORY_SORTS,
  searchRepositories,
  sortRepositories,
} from '@/lib/portfolio/search'
import { toRepositoryHref } from '@/lib/portfolio/to-repository-href'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { isHTMLElement } from '@/lib/utils/dom'
import { linkedCardHref } from '@/lib/utils/linked-card'

import { CockpitCard, type DetailsStart } from './CockpitCard'
import { CockpitCardSkeletons } from './CockpitCardSkeletons'
import { COCKPIT_GRID_CLASS, CockpitHeader } from './CockpitLayout'
import { CompareBar } from './CompareBar'
import { LostCard } from './LostCard'
import { NEXT_ACTION_ID } from './NextActionForm'
import { NoteAndLinks } from './NoteAndLinks'
import { RepositoryDetailsPanel } from './RepositoryDetailsPanel'
import { RepositorySearchField } from './RepositorySearchField'
import { RepositorySortSelect } from './RepositorySortSelect'
import { RepositoryViews } from './RepositoryViews'
import { findRowIndex, focusRowControl, type RowControl } from './row-focus'
import { UncountedNotice } from './UncountedNotice'
import { useAddressParams } from './useAddressParams'
import { useCompare } from './useCompare'
import { usePortfolio } from './usePortfolio'
import { useRefreshWhenOutdated } from './useRefreshWhenOutdated'
import { useRepositoryNote, type CustomLinkType } from './useRepositoryNote'

/** With the editor, the largest part of the page: loaded when a note is opened. */
const NoteModal = dynamic(
  async () =>
    import('@/components/Modals/NoteModal').then(({ NoteModal }) => NoteModal),
  { ssr: false },
)

/** The button of {@link NoteAndLinks} that is there whatever the links are. */
const EDIT_NOTE_SELECTOR = '[data-edit-note]'

/** What gets the focus in the details that were opened for it. */
const START_SELECTORS: Record<DetailsStart, string | null> = {
  details: null,
  'next-action': `#${NEXT_ACTION_ID}`,
  note: EDIT_NOTE_SELECTOR,
}

interface ProjectCockpitProps {
  /** The repositories on a board, from {@link loadPortfolio}. */
  portfolio: Portfolio
  /** Cards whose repository GitHub does not return, from the same call. */
  cardsWithoutRepository: readonly PortfolioCard[]
  /** The link types the user made. */
  customLinkTypes: readonly CustomLinkType[]
  /** The signed-in account, for the drafts of its notes. */
  userId: string
}

/**
 * The page `/cockpit`.
 *
 * View (`view`), search (`q`), sort (`sort`) and the open repository (`repo`)
 * stand in the address.
 *
 * @example
 * <ProjectCockpit
 *   portfolio={load.portfolio}
 *   cardsWithoutRepository={load.cardsWithoutRepository}
 *   customLinkTypes={[{ value: 'my-service', label: 'My Service' }]}
 *   userId={claims.sub}
 * />
 */
export const ProjectCockpit = memo(function ProjectCockpit({
  portfolio,
  cardsWithoutRepository,
  customLinkTypes: loadedLinkTypes,
  userId,
}: ProjectCockpitProps) {
  const { repositories, isWaitingFor, saveChange } = usePortfolio(portfolio)
  const { openNote, cancelNote, noteDialog, customLinkTypes } =
    useRepositoryNote({
      repositories: portfolio.repositories,
      cardsWithoutRepository,
      customLinkTypes: loadedLinkTypes,
      userId,
      loadedAt: portfolio.loadedAt,
    })
  useRefreshWhenOutdated(portfolio)
  const { picked, isFull, setPicked, clearPicked } = useCompare(repositories)

  const [params, changeParams] = useAddressParams()
  // Chosen once: the last active repository that is done must not swap the
  // list under the user
  const [openingViewId] = useState<CockpitViewId>(() =>
    repositories.some((repository) => isInCockpitView(repository, 'active'))
      ? 'active'
      : 'all',
  )
  const viewId =
    COCKPIT_VIEWS.find(({ id }) => id === params.get('view'))?.id ??
    openingViewId
  const sortId =
    REPOSITORY_SORTS.find(({ id }) => id === params.get('sort'))?.id ??
    'recently-pushed'
  const searchText = params.get('q') ?? ''

  const pressedViewRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  /** Which control opened the details, and where its card stood. */
  const detailsOpenerRef = useRef<{ start: DetailsStart; rowIndex: number }>({
    start: 'details',
    rowIndex: 0,
  })
  const noteOpenerRef = useRef<HTMLElement>(null)

  // The cards are not guessed while what they depend on is on its way
  const isWaiting = [viewId, sortId].some(isWaitingFor)
  const matching = useMemo(
    () =>
      isWaiting
        ? []
        : sortRepositories(
            searchRepositories(
              repositories.filter((other) => isInCockpitView(other, viewId)),
              searchText,
            ),
            sortId,
          ),
    [repositories, isWaiting, viewId, searchText, sortId],
  )
  const lostCards =
    viewId === 'all' && !isWaiting
      ? cardsWithoutRepository.filter(({ owner, name, boardName }) =>
          matchesSearch(searchText, [`${owner}/${name}`, boardName]),
        )
      : []
  const shownCount = matching.length + lostCards.length

  const requestedName = params.get('repo') ?? ''
  const openRepository =
    repositories.find((other) => isNamed(other, requestedName)) ??
    repositories.find(({ cards }) =>
      cards.some((card) => isNamed(card, requestedName)),
    )

  /** Puts the focus on a card, or on the pressed view when none is shown. */
  const focusCard = useCallback(
    (rowIndex: number, control: RowControl): void => {
      const isOnCard =
        focusRowControl(listRef.current, rowIndex, control) ||
        // "Set next action" goes when there is one
        focusRowControl(listRef.current, rowIndex, 'details')
      if (!isOnCard) pressedViewRef.current?.focus()
    },
    [],
  )

  const moveToStage = useCallback(
    (repository: PortfolioRepository, stage: Stage): void => {
      const rowIndex = findRowIndex(listRef.current, repository.id)
      // flushSync: whether the card is still there is known after the change
      flushSync(() => void saveChange([repository], { stage }))
      if (findRowIndex(listRef.current, repository.id) !== -1) return
      focusCard(rowIndex, 'stage')
    },
    [saveChange, focusCard],
  )

  const openDetails = useCallback(
    (repository: PortfolioRepository, start: DetailsStart): void => {
      cancelNote()
      detailsOpenerRef.current = {
        start,
        rowIndex: findRowIndex(listRef.current, repository.id),
      }
      changeParams({ repo: repository.fullName })
    },
    [changeParams, cancelNote],
  )

  const openNoteFrom = useCallback(
    (cardId: string, opener: HTMLElement): void => {
      noteOpenerRef.current = opener
      openNote(cardId)
    },
    [openNote],
  )

  const focusNoteOpener = (cardId: string): void => {
    const opener = noteOpenerRef.current
    if (opener?.isConnected) {
      opener.focus()
      return
    }
    // "Add link" and "Add deploy" go when the link is there
    const editButton = document.querySelector(EDIT_NOTE_SELECTOR)
    if (isHTMLElement(editButton)) {
      editButton.focus()
      return
    }
    const repository = findRepositoryOfCard(repositories, cardId)
    // -1 for a card that is not shown any more: the pressed view takes it
    const rowIndex = repository
      ? findRowIndex(listRef.current, repository.id)
      : -1
    focusCard(rowIndex, 'note')
  }

  const showAllCards = (): void => {
    flushSync(() => changeParams({ view: 'all', q: '' }))
    focusCard(0, 'details')
  }

  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <CockpitHeader />

      {requestedName !== '' && !openRepository && (
        <NoDetailsNotice
          fullName={requestedName}
          lostCard={cardsWithoutRepository.find((card) =>
            isNamed(card, requestedName),
          )}
        />
      )}

      <RepositoryViews
        pressedRef={pressedViewRef}
        viewId={viewId}
        views={COCKPIT_VIEWS.map(({ id, label }) => ({
          id,
          label,
          count: isWaitingFor(id)
            ? null
            : repositories.filter((other) => isInCockpitView(other, id))
                .length + (id === 'all' ? cardsWithoutRepository.length : 0),
        }))}
        onViewChange={(view) => {
          cancelNote()
          changeParams({ view, q: '', repo: '' })
        }}
      />

      <div className="flex flex-wrap items-center gap-2 py-4">
        <RepositorySearchField
          searchText={searchText}
          onSearchTextChange={(text) => {
            cancelNote()
            changeParams({ q: text }, { isTyping: true })
          }}
        />
        <RepositorySortSelect
          sortId={sortId}
          onSortChange={(chosen) =>
            changeParams({ sort: chosen === 'recently-pushed' ? '' : chosen })
          }
        />
      </div>

      <UncountedNotice repositories={repositories} />

      {/* The number of the view covers all of its cards, this one the search */}
      <p role="status" className="sr-only">
        {isWaiting
          ? 'Loading counts…'
          : `${shownCount.toLocaleString('en-US')} ${shownCount === 1 ? 'card' : 'cards'}`}
      </p>

      {isWaiting ? (
        <ul className={COCKPIT_GRID_CLASS}>
          <CockpitCardSkeletons />
        </ul>
      ) : (
        <ul
          ref={listRef}
          aria-label="Repositories"
          className={COCKPIT_GRID_CLASS}
        >
          {matching.map((repository) => (
            <CockpitCard
              key={repository.id}
              repository={repository}
              isPicked={picked.includes(repository)}
              isCompareFull={isFull}
              onPickedChange={setPicked}
              onStageChange={moveToStage}
              onOpenDetails={openDetails}
              onOpenNote={openNoteFrom}
            />
          ))}
          {lostCards.map((card) => (
            <LostCard key={card.id} card={card} onOpenNote={openNoteFrom} />
          ))}
        </ul>
      )}

      {!isWaiting && shownCount === 0 && (
        <EmptyCockpit
          hasCards={repositories.length + cardsWithoutRepository.length > 0}
          isViewEmpty={viewId === 'active' && searchText === ''}
          onShowAll={showAllCards}
        />
      )}

      {openRepository && (
        <RepositoryDetailsPanel
          key={openRepository.id}
          repository={openRepository}
          saveChange={saveChange}
          onClose={() => {
            cancelNote()
            changeParams({ repo: '' })
          }}
          onOpenAutoFocus={(event) => {
            const selector = START_SELECTORS[detailsOpenerRef.current.start]
            const start =
              selector &&
              isHTMLElement(event.currentTarget) &&
              event.currentTarget.querySelector(selector)
            if (!isHTMLElement(start)) return
            event.preventDefault()
            start.focus()
          }}
          onReturnFocus={() => {
            const { start, rowIndex } = detailsOpenerRef.current
            const currentIndex = findRowIndex(
              listRef.current,
              openRepository.id,
            )
            // Its card may have left the view with a new stage
            focusCard(currentIndex === -1 ? rowIndex : currentIndex, start)
            detailsOpenerRef.current = { start: 'details', rowIndex: 0 }
          }}
          memory={
            <NoteAndLinks
              repository={openRepository}
              customLinkTypes={customLinkTypes}
              onEdit={(opener) => {
                const [card] = openRepository.cards
                if (card) openNoteFrom(card.id, opener)
              }}
            />
          }
        />
      )}

      {noteDialog && (
        <NoteModal
          // The dialog keeps what it opened with: another card needs its own
          key={noteDialog.cardId}
          {...noteDialog}
          onReturnFocus={() => focusNoteOpener(noteDialog.cardId)}
        />
      )}

      <CompareBar picked={picked} onClear={clearPicked} />
    </div>
  )
}, areServerRenderedPropsEqual)

/** Says why the address opened no details, and where they are. */
const NoDetailsNotice = memo(function NoDetailsNotice({
  fullName,
  lostCard,
}: {
  /** The name in the address. */
  fullName: string
  /** Its card, when GitHub does not return the repository. */
  lostCard: PortfolioCard | undefined
}) {
  const linkClass = `${LINK_TEXT_CLASS} underline underline-offset-4`
  const isInboxOn = !useOffPageIds().includes('inbox')
  return (
    <p
      role="status"
      className="bg-card mt-6 rounded-lg border p-4 text-sm wrap-anywhere"
    >
      {lostCard ? (
        <>
          GitHub does not return {fullName}. Its card is on board{' '}
          <Link
            href={linkedCardHref(lostCard.boardId, lostCard.id)}
            className={linkClass}
          >
            {lostCard.boardName}
          </Link>
          .
        </>
      ) : (
        <>
          {fullName} is on no board, so it has no note and no links here.{' '}
          {isInboxOn && (
            <Link
              href={toRepositoryHref(ROUTES.INBOX, fullName)}
              className={linkClass}
            >
              Open it in Repository Inbox
            </Link>
          )}
        </>
      )}
    </p>
  )
})

/** Says why there is no card, and leads to some. */
const EmptyCockpit = memo(function EmptyCockpit({
  hasCards,
  isViewEmpty,
  onShowAll,
}: {
  /** There are cards in another view, or without the search. */
  hasCards: boolean
  /** The view Active is shown, without a search. */
  isViewEmpty: boolean
  onShowAll: () => void
}) {
  if (!hasCards) {
    return (
      <div className="space-y-4 px-4 py-14 text-center">
        <p>
          No repository is on a board yet. Add one to a board, and it is here
          too.
        </p>
        <Button asChild variant="outline">
          <Link href={ROUTES.BOARDS}>Open your boards</Link>
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-4 px-4 py-14 text-center">
      <p>
        {isViewEmpty
          ? 'Nothing is active. A repository in Active, Polish, Waiting or Maintenance is here.'
          : 'No card matches.'}
      </p>
      <Button variant="outline" onClick={onShowAll}>
        Show all cards
      </Button>
    </div>
  )
})
