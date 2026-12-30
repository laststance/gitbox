'use client'

import { configureStore } from '@reduxjs/toolkit'
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react'
import { Provider } from 'react-redux'

import { BoardsPageContent } from '@/components/Boards/BoardsPageContent'
import { useOffPageIds } from '@/components/PageSwitches'
import { FocusBoard } from '@/components/Portfolio/FocusBoard'
import { ProjectCockpit } from '@/components/Portfolio/ProjectCockpit'
import { RepositoryInbox } from '@/components/Portfolio/RepositoryInbox'
import { VigilPage } from '@/components/Portfolio/VigilPage'
import type { OnboardingPageId } from '@/lib/page-switches/model'
import { rootReducer, type RootState } from '@/lib/redux/store'

import { buildMockData, type MockData } from './mock-data'
import { MockPageContext, type MockPageActions } from './mock-page-context'
import { listOnboardingSteps } from './onboarding-steps'
import { OnboardingPopoverContext } from './OnboardingFocusBranch'
import { playOnboarding, type PlayedOnboarding } from './play-onboarding'

/** What the user wrote above their boards, `null` for the texts of GitBox. */
interface BoardsPageTexts {
  title: string | null
  subtitle: string | null
}

export interface OnboardingRunProps {
  pageId: OnboardingPageId
  /** Those of the user, so the mock page looks as their page does. */
  settings: RootState['settings']
  boardsPageTexts?: BoardsPageTexts
  /** The onboarding counts as finished from here on. */
  onLastStepShown: () => void
  /** `Done`, the close button or Escape. */
  onEnd: () => void
}

/**
 * An onboarding from the press on the beacon to its end: the page with mock
 * data, and the steps over it.
 *
 * Loaded by {@link OnboardingHost} with the press. `Again` draws a new round:
 * new mock data, a new store, and nothing of the round before.
 *
 * @example
 * <OnboardingRun pageId="inbox" settings={settings} onLastStepShown={finish} onEnd={end} />
 */
export const OnboardingRun = memo(function OnboardingRun(
  props: OnboardingRunProps,
) {
  const [round, setRound] = useState(0)
  return (
    <OnboardingRound
      key={round}
      {...props}
      onAgain={() => setRound((previous) => previous + 1)}
    />
  )
})

/** One pass through the steps. Its first render makes all that belongs to it. */
const OnboardingRound = memo(function OnboardingRound({
  pageId,
  settings,
  boardsPageTexts,
  onLastStepShown,
  onAgain,
  onEnd,
}: OnboardingRunProps & { onAgain: () => void }) {
  const isFavoritesOn = !useOffPageIds().includes('favorites')
  const [mockData] = useState(() => buildMockData(Date.now()))
  // Not stored in the browser, and nothing the user saved is in it
  const [store] = useState(() =>
    configureStore({ reducer: rootReducer, preloadedState: { settings } }),
  )
  const pageRef = useRef<HTMLDivElement>(null)
  const playedRef = useRef<PlayedOnboarding>(null)
  const [actions] = useState(() =>
    makeMockActions(() => playedRef.current?.tellStageSaved()),
  )

  // The handlers of the round it began with: another render changes neither
  // what they do nor the steps
  const callbacksRef = useRef({ onLastStepShown, onAgain, onEnd })
  const [popover, setPopover] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!pageRef.current) return
    const played = playOnboarding({
      page: pageRef.current,
      steps: listOnboardingSteps(pageId, { isFavoritesOn }),
      onPopoverChange: setPopover,
      ...callbacksRef.current,
    })
    playedRef.current = played
    return played.stop
  }, [pageId, isFavoritesOn])

  // Another popover does not draw the page anew
  const mockPage = useMemo(
    () => renderMockPage(pageId, mockData, boardsPageTexts),
    [pageId, mockData, boardsPageTexts],
  )

  return (
    <Provider store={store}>
      <MockPageContext value={actions}>
        <OnboardingPopoverContext value={popover}>
          <div ref={pageRef}>{mockPage}</div>
        </OnboardingPopoverContext>
      </MockPageContext>
    </Provider>
  )
})

/** The page itself, with mock data in place of what the server sends. */
function renderMockPage(
  pageId: OnboardingPageId,
  { portfolio, portfolioOnBoards, factsById, boards, boardSummaries }: MockData,
  boardsPageTexts: BoardsPageTexts = { title: null, subtitle: null },
): ReactElement {
  const pages: Record<OnboardingPageId, () => ReactElement> = {
    inbox: () => <RepositoryInbox portfolio={portfolio} />,
    focus: () => (
      <FocusBoard portfolio={portfolioOnBoards.focus} leftOutCount={0} />
    ),
    cockpit: () => (
      <ProjectCockpit
        portfolio={portfolioOnBoards.cockpit}
        cardsWithoutRepository={[]}
        customLinkTypes={[]}
        userId="onboarding"
      />
    ),
    vigil: () => <VigilPage portfolio={portfolio} factsById={factsById} />,
    boards: () => (
      <BoardsPageContent
        texts={boardsPageTexts}
        boards={boards}
        summaries={boardSummaries}
      />
    ),
  }
  return pages[pageId]()
}

/** Answers every save at once. Nothing is sent. */
function makeMockActions(onStageSaved: () => void): MockPageActions {
  return {
    saveRepositoryPortfolio: async (_repositoryIds, change) => {
      if (change.stage && change.stage !== 'Inbox') onStageSaved()
      return { success: true, data: { change, savedAt: Date.now() } }
    },
    toggleBoardFavorite: async () => ({ success: true, isFavorite: true }),
    updateBoardPositions: async () => ({ success: true, data: undefined }),
  }
}
