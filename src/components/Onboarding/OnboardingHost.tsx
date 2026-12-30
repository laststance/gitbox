'use client'

import * as Sentry from '@sentry/nextjs'
import {
  Activity,
  memo,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { useOnboardingPageIds } from '@/components/PageSwitches'
import { useSwitchSaves } from '@/hooks/use-switch-saves'
import { setOnboardingSwitch } from '@/lib/actions/user-settings'
import { TOAST_WITH_ACTION_DURATION_MS } from '@/lib/constants/toast'
import type { OnboardingPageId } from '@/lib/page-switches/model'
import { pageSwitchesReceived } from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppDispatch, useAppStore } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { isHTMLElement } from '@/lib/utils/dom'
import { reloadPage } from '@/lib/utils/reload-page'

import { OnboardingHostContext } from './onboarding-host-context'
import { BEACON_SELECTOR } from './OnboardingBeacon'
import type { OnboardingRunProps } from './OnboardingRun'

interface OnboardingHostProps {
  pageId: OnboardingPageId
  /** The texts the user gave `/boards`: the mock page has them too. */
  boardsPageTexts?: OnboardingRunProps['boardsPageTexts']
  /** The page with the data of the user. */
  children: ReactNode
}

/** What is on the screen in place of the page, and where the page was. */
interface Run {
  /** Loaded with the press: a page nobody plays it on has no code of it. */
  Component: ComponentType<OnboardingRunProps>
  settings: OnboardingRunProps['settings']
  scrollTop: number
}

/**
 * Plays the onboarding of a page in the place of the page.
 *
 * The page of the user is hidden meanwhile and keeps its view, its search and
 * its selection: `Activity` takes its effects away and brings them back. The
 * mock page is another one, with a store of its own ({@link OnboardingRun}).
 *
 * The onboarding is finished once its last step is on the screen, and saved
 * then: the user can leave it from there with Back too. The beacon stays away
 * when the page is there again.
 *
 * Rendered by the five pages around all they show, also around the message
 * that GitHub gave no repositories.
 *
 * @example
 * <OnboardingHost pageId="inbox">
 *   <RepositoryInbox portfolio={load.portfolio} />
 * </OnboardingHost>
 */
export const OnboardingHost = memo(function OnboardingHost({
  pageId,
  boardsPageTexts,
  children,
}: OnboardingHostProps) {
  const dispatch = useAppDispatch()
  const store = useAppStore()
  const isOnInAccount = useOnboardingPageIds().includes(pageId)
  const { presses, save } = useSwitchSaves({
    action: 'setOnboardingSwitch',
    send: async (isOn: boolean) => setOnboardingSwitch(pageId, isOn),
    onSaved: (switches) => dispatch(pageSwitchesReceived(switches)),
    failureTitle: 'Could not save that you finished the onboarding',
  })
  const [run, setRun] = useState<Run | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const isLoadingRef = useRef(false)
  /** `Again` leads to the last step once more. */
  const isSavedRef = useRef(false)

  // Gone before the answer. A refused save brings it back. Not on the hidden
  // page either: its tooltip would stay on the screen
  const isOffered = isOnInAccount && presses.length === 0 && run === null

  const hostValue = useMemo(() => {
    const play = async (): Promise<void> => {
      // The second press of a double-click
      if (isLoadingRef.current) return
      isLoadingRef.current = true
      try {
        const { OnboardingRun } = await import('./OnboardingRun')
        isSavedRef.current = false
        setRun({
          Component: OnboardingRun,
          settings: store.getState().settings,
          scrollTop: findScroller(rootRef.current)?.scrollTop ?? 0,
        })
      } catch (error) {
        Sentry.captureException(error, { tags: { action: 'playOnboarding' } })
        toast.error('The onboarding could not be loaded', {
          description: 'Reload the page and try again.',
          duration: TOAST_WITH_ACTION_DURATION_MS,
          action: { label: 'Reload page', onClick: reloadPage },
        })
      } finally {
        isLoadingRef.current = false
      }
    }
    return { isOffered, play: () => void play() }
  }, [isOffered, store])

  const end = (): void => {
    const root = rootRef.current
    flushSync(() => setRun(null))
    const scroller = findScroller(root)
    if (scroller && run) scroller.scrollTop = run.scrollTop
    // After the panel of the mock page, which gives the focus back as well
    setTimeout(() => focusPage(root))
  }

  return (
    // No box of its own: the page is laid out as without it
    <div ref={rootRef} className="contents">
      <Activity mode={run ? 'hidden' : 'visible'}>
        <OnboardingHostContext value={hostValue}>
          {children}
        </OnboardingHostContext>
      </Activity>
      {run && (
        <run.Component
          pageId={pageId}
          settings={run.settings}
          boardsPageTexts={boardsPageTexts}
          onLastStepShown={() => {
            if (isSavedRef.current) return
            isSavedRef.current = true
            void save(false)
          }}
          onEnd={end}
        />
      )}
    </div>
  )
}, areServerRenderedPropsEqual)

/** The element a page scrolls in: `main` of the layout. */
const findScroller = (root: HTMLElement | null): HTMLElement | null =>
  root?.closest('main') ?? null

/** Puts the focus on the beacon, or on the title of the page without one. */
function focusPage(root: HTMLElement | null): void {
  const target =
    root?.querySelector(BEACON_SELECTOR) ?? root?.querySelector('h1')
  if (!isHTMLElement(target)) return
  // A title that can be edited has a place in the order of the Tab key
  if (!target.hasAttribute('tabindex') && target.tagName === 'H1') {
    target.tabIndex = -1
  }
  target.focus({ preventScroll: true })
}
