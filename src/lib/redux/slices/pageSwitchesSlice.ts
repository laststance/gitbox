/**
 * Page Switches Slice
 *
 * The latest answer of the server about the pages the user has turned off.
 *
 * In the store, because the router keeps pages it has loaded before: their
 * layout would bring the links back that a save has just taken away. Not
 * stored in the browser, because the server sends it with every page.
 */

import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import type { PageSwitches } from '@/lib/page-switches/model'

interface PageSwitchesState {
  /** `null` until a page with the sidebar was shown. */
  latest: PageSwitches | null
}

const initialState: PageSwitchesState = { latest: null }

const pageSwitchesSlice = createSlice({
  name: 'pageSwitches',
  initialState,
  reducers: {
    /**
     * Takes an answer of the server unless a later one is here. Dispatched by
     * {@link PageSwitchesProvider} for what a layout brings, and by
     * {@link PageSwitchList} for what a save returns. With the same time the
     * one that comes now wins: it is the last save of this tab.
     */
    pageSwitchesReceived: (state, action: PayloadAction<PageSwitches>) => {
      if (!state.latest || action.payload.at >= state.latest.at) {
        state.latest = action.payload
      }
    },
  },
})

export const { pageSwitchesReceived } = pageSwitchesSlice.actions

export default pageSwitchesSlice.reducer

/**
 * Reads the latest answer. Called by {@link PageSwitchesProvider}.
 *
 * @param state - Redux state with the slice.
 * @returns The answer, `null` when there was none.
 */
export const selectPageSwitches = (state: {
  pageSwitches: PageSwitchesState
}): PageSwitches | null => state.pageSwitches.latest

/** One array for every call: a new one would draw its readers again. */
const NO_PAGE_IS_OFF: SidebarPageId[] = []

/**
 * Reads the pages that are off. Called by {@link CommandPalette} and
 * {@link ShortcutsHelp}, which stand in the root layout, outside of
 * {@link PageSwitchesProvider}. Everything else asks {@link useOffPageIds}.
 *
 * @param state - Redux state with the slice.
 * @returns The ids. None until a page with the sidebar was shown.
 */
export const selectOffPageIds = (state: {
  pageSwitches: PageSwitchesState
}): SidebarPageId[] => state.pageSwitches.latest?.offPageIds ?? NO_PAGE_IS_OFF
