'use client'

import {
  createContext,
  memo,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react'

import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import type { PageSwitches } from '@/lib/page-switches/model'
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

interface PageSwitchesProviderProps {
  /** What the layout has read on the server. */
  switches: PageSwitches
  children: ReactNode
}

/**
 * Hands down the pages that are off: what the layout brought, or the store when
 * a later answer is there. A layout the router kept from before a save knows
 * less than the store.
 *
 * Rendered by the four layouts with a sidebar, around the sidebar and the page.
 * The first render has the value of the server, so both sides draw the same
 * rows. The store gets it after that, never on the server, where all requests
 * share one store.
 *
 * @example
 * <PageSwitchesProvider switches={{ offPageIds: ['focus'], at: 1798628400000 }}>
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
  const { offPageIds } = latest && latest.at >= switches.at ? latest : switches

  useLayoutEffect(() => {
    dispatch(pageSwitchesReceived(switches))
  }, [dispatch, switches])

  return <OffPageIdsContext value={offPageIds}>{children}</OffPageIdsContext>
})
