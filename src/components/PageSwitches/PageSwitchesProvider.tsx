'use client'

import {
  createContext,
  memo,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react'

import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import type { OnboardingPageId, PageSwitches } from '@/lib/page-switches/model'
import {
  pageSwitchesReceived,
  selectPageSwitches,
} from '@/lib/redux/slices/pageSwitchesSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'

/** Every page is on where nobody says otherwise, as in a story. */
const OffPageIdsContext = createContext<readonly SidebarPageId[]>([])

/**
 * The pages the user has turned off. A link to one of them is left out. Called
 * by every part of a page that has such a link, by the sidebar and by the
 * switches in the settings.
 *
 * @returns The ids, none outside of {@link PageSwitchesProvider}.
 * @example
 * const isCockpitOn = !useOffPageIds().includes('cockpit')
 */
export function useOffPageIds(): readonly SidebarPageId[] {
  return useContext(OffPageIdsContext)
}

/** None without a provider: a page that nobody knows about offers nothing. */
const OnboardingPageIdsContext = createContext<readonly OnboardingPageId[]>([])

/**
 * The pages that offer their onboarding. Called by {@link OnboardingHost} and
 * by the switches in the settings.
 *
 * @returns The ids, none outside of {@link PageSwitchesProvider}.
 * @example
 * const isOffered = useOnboardingPageIds().includes('inbox')
 */
export function useOnboardingPageIds(): readonly OnboardingPageId[] {
  return useContext(OnboardingPageIdsContext)
}

interface PageSwitchesProviderProps {
  /** What the layout has read on the server. */
  switches: PageSwitches
  children: ReactNode
}

/**
 * Hands down the pages that are off and those that offer their onboarding: what
 * the layout brought, or the store when a later answer is there. A layout the router kept from before a save knows
 * less than the store.
 *
 * Rendered by the four layouts with a sidebar, around the sidebar and the page.
 * The first render has the value of the server, so both sides draw the same
 * rows. The store gets it after that, never on the server, where all requests
 * share one store.
 *
 * @example
 * <PageSwitchesProvider switches={await loadPageSwitches()}>
 *   <Sidebar />
 *   <main>{children}</main>
 * </PageSwitchesProvider>
 */
export const PageSwitchesProvider = memo(function PageSwitchesProvider({
  switches,
  children,
}: PageSwitchesProviderProps) {
  const dispatch = useAppDispatch()
  const latest = useAppSelector(selectPageSwitches)
  const { offPageIds, onboardingPageIds } =
    latest && latest.at >= switches.at ? latest : switches

  useLayoutEffect(() => {
    dispatch(pageSwitchesReceived(switches))
  }, [dispatch, switches])

  return (
    <OffPageIdsContext value={offPageIds}>
      <OnboardingPageIdsContext value={onboardingPageIds}>
        {children}
      </OnboardingPageIdsContext>
    </OffPageIdsContext>
  )
})
