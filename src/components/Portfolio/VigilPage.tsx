/**
 * Vigil
 *
 * The repositories that need a look, in five lanes: a red build, somebody who
 * waits, a broken automation, no CI, and pushes that hide that nobody works
 * there. Everything else is quiet.
 */

'use client'

import { ChevronRight } from 'lucide-react'
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { PAGE_FRAME_CLASS } from '@/components/Layout/PageHeader'
import { Button } from '@/components/ui/button'
import { isNamed } from '@/lib/portfolio/is-named'
import type { Portfolio } from '@/lib/portfolio/load-portfolio'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import {
  buildVigilLanes,
  findVigilFacts,
  type VigilFactsById,
  type VigilLaneId,
  type VigilLanes,
} from '@/lib/portfolio/vigil'
import { cn } from '@/lib/utils'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { reloadPage } from '@/lib/utils/reload-page'

import { RepositoryDetailsPanel } from './RepositoryDetailsPanel'
import { findRowIndex, focusRowControl } from './row-focus'
import { useAddressParams } from './useAddressParams'
import { useArrived } from './useArrived'
import { usePortfolio } from './usePortfolio'
import { useVigilKeys } from './useVigilKeys'
import { VigilHeader } from './VigilHeader'
import { VigilLane } from './VigilLane'
import { VigilRow } from './VigilRow'
import { VigilRowSkeletons } from './VigilRowSkeletons'
import { VigilSection } from './VigilSection'

const NO_LANES: readonly string[] = []

/** Where a repository stands on the page, `null` for nowhere. */
type VigilPlace = VigilLaneId | 'quiet' | null

interface VigilPageProps {
  /** The repositories that are neither forks nor archived, from {@link loadVigil}. */
  portfolio: Portfolio
  /** What GitHub says about them. It arrives seconds later. */
  factsById: Promise<VigilFactsById>
}

/**
 * The page `/vigil`. The open repository (`repo`) stands in the address.
 *
 * No lane is guessed: until GitHub has answered there are placeholders, and a
 * repository GitHub left out is named by a line and never called quiet.
 *
 * @example
 * <VigilPage portfolio={load.portfolio} factsById={load.factsById} />
 */
export const VigilPage = memo(function VigilPage({
  portfolio,
  factsById: sentFactsById,
}: VigilPageProps) {
  const { repositories, saveChange } = usePortfolio(portfolio)
  const { byId: factsById, isLatest } = useArrived(sentFactsById)
  const [params, changeParams] = useAddressParams()
  const [isQuietOpen, setIsQuietOpen] = useState(false)
  const quietListId = useId()

  /** Around every row of the page, those of the quiet list too. */
  const rowsRef = useRef<HTMLDivElement>(null)
  const quietButtonRef = useRef<HTMLButtonElement>(null)
  /** Where the row stood whose details are open. */
  const openedRef = useRef<{ rowIndex: number; place: VigilPlace }>({
    rowIndex: 0,
    place: null,
  })

  const vigil = useMemo(
    () => factsById && buildVigilLanes(repositories, factsById),
    [repositories, factsById],
  )
  const requestedName = params.get('repo') ?? ''
  const openRepository = repositories.find((repository) =>
    isNamed(repository, requestedName),
  )

  const openDetails = useCallback(
    (repository: PortfolioRepository): void => {
      openedRef.current = {
        rowIndex: findRowIndex(rowsRef.current, repository.id),
        place: findPlace(vigil, repository.id),
      }
      changeParams({ repo: repository.fullName })
    },
    [changeParams, vigil],
  )

  const toggleQuiet = (): void => setIsQuietOpen((wasOpen) => !wasOpen)
  useVigilKeys(rowsRef, () => {
    const button = quietButtonRef.current
    const focused = document.activeElement
    flushSync(toggleQuiet)
    // The list took the row that had the focus with it
    if (focused && !focused.isConnected) button?.focus()
    // The key works from anywhere on the page: show the list it opened
    else button?.scrollIntoView({ block: isQuietOpen ? 'nearest' : 'start' })
  })

  return (
    <div className={`@container ${PAGE_FRAME_CLASS}`}>
      <VigilHeader
        status={vigil ? describeCounts(vigil) : "Loading GitHub's answers…"}
      />

      {!vigil && (
        <div className="space-y-8">
          <VigilRowSkeletons />
        </div>
      )}

      {vigil && repositories.length === 0 && (
        <p className="px-4 py-14 text-center">
          There is no repository to look after. Forks and repositories archived
          on GitHub are left out here.
        </p>
      )}

      {vigil && repositories.length > 0 && (
        <div ref={rowsRef} className="space-y-8">
          {/* Not while newer answers are on their way: they may have them */}
          {isLatest && vigil.unansweredCount > 0 && (
            <UnansweredNotice repositoryCount={vigil.unansweredCount} />
          )}

          <div data-onboarding="lanes" className="space-y-8">
            {vigil.lanes.map((lane) => (
              <VigilLane
                key={lane.id}
                lane={lane}
                onOpenDetails={openDetails}
              />
            ))}
          </div>

          {vigil.quiet.length > 0 && (
            <section aria-label="Quiet repositories" className="space-y-3">
              <Button
                ref={quietButtonRef}
                variant="ghost"
                className="-ml-3 pointer-coarse:h-11"
                aria-expanded={isQuietOpen}
                aria-controls={isQuietOpen ? quietListId : undefined}
                onClick={toggleQuiet}
              >
                <ChevronRight
                  className={cn(
                    'transition-transform motion-reduce:transition-none',
                    isQuietOpen && 'rotate-90',
                  )}
                  aria-hidden
                />
                {vigil.quiet.length.toLocaleString('en-US')} quiet, nothing to
                triage
              </Button>
              {isQuietOpen && (
                <ul
                  id={quietListId}
                  className="bg-card divide-y overflow-hidden rounded-lg border"
                >
                  {vigil.quiet.map((repository) => (
                    <VigilRow
                      key={repository.id}
                      repository={repository}
                      facts={findVigilFacts(factsById ?? {}, repository.id)}
                      reason={null}
                      also={NO_LANES}
                      onOpenDetails={openDetails}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {openRepository && (
        <RepositoryDetailsPanel
          key={openRepository.id}
          repository={openRepository}
          saveChange={saveChange}
          onClose={() => changeParams({ repo: '' })}
          onReturnFocus={() => {
            const { rowIndex, place } = openedRef.current
            openedRef.current = { rowIndex: 0, place: null }
            const currentIndex = findRowIndex(
              rowsRef.current,
              openRepository.id,
            )
            // A new stage took it out of its lane: the row that took its
            // place gets the focus, also when the quiet list shows it now
            const hasLeft =
              currentIndex === -1 ||
              (place !== null && place !== findPlace(vigil, openRepository.id))
            const isOnRow = focusRowControl(
              rowsRef.current,
              hasLeft ? rowIndex : currentIndex,
              'details',
            )
            if (!isOnRow) quietButtonRef.current?.focus()
          }}
          vigil={
            <VigilSection
              repository={openRepository}
              facts={factsById && findVigilFacts(factsById, openRepository.id)}
            />
          }
        />
      )}
    </div>
  )
}, areServerRenderedPropsEqual)

/** Says for how many repositories the page knows nothing, and offers another try. */
const UnansweredNotice = memo(function UnansweredNotice({
  repositoryCount,
}: {
  repositoryCount: number
}) {
  return (
    <p role="status" className="text-muted-foreground text-sm">
      GitHub did not answer for {repositoryCount.toLocaleString('en-US')}{' '}
      {repositoryCount === 1 ? 'repository' : 'repositories'}.{' '}
      <Button
        variant="link"
        className="h-auto p-0 pointer-coarse:h-11"
        onClick={reloadPage}
      >
        Reload page
      </Button>
    </p>
  )
})

/** `53 need attention · 171 quiet`. */
function describeCounts({ lanes, quiet }: VigilLanes): string {
  const rowCount = lanes.reduce((sum, { entries }) => sum + entries.length, 0)
  const verb = rowCount === 1 ? 'needs' : 'need'
  return `${rowCount.toLocaleString('en-US')} ${verb} attention · ${quiet.length.toLocaleString('en-US')} quiet`
}

function findPlace(vigil: VigilLanes | null, repositoryId: number): VigilPlace {
  const lane = vigil?.lanes.find(({ entries }) =>
    entries.some(({ repository }) => repository.id === repositoryId),
  )
  if (lane) return lane.id
  return vigil?.quiet.some(({ id }) => id === repositoryId) ? 'quiet' : null
}
