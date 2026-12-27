/**
 * Portfolio Slice
 *
 * The stages, priorities and next actions saved since the browser loaded the
 * app, in the order they were made. A page shows them over what the server
 * sent. They live here and not in the page, because Back shows a page with
 * the data it had before: a stage saved on another page, or on this one
 * before leaving it, would be the old one again.
 *
 * Not persisted: a page that is loaded anew reads them from the database.
 */

import type { PayloadAction } from '@reduxjs/toolkit'
import { createSlice } from '@reduxjs/toolkit'

import type { PortfolioChange } from '@/lib/portfolio/model'

/** One change for one or many repositories. */
export interface PortfolioSave {
  saveId: string
  /** GitHub's repository ids. */
  repositoryIds: number[]
  change: PortfolioChange
  /** When the server stored it, by its clock. `null` while nobody knows. */
  savedAt: number | null
}

/** Shape of the `state.portfolio` Redux slice. */
interface PortfolioState {
  /** Oldest first. A save that was refused is taken out again. */
  saves: PortfolioSave[]
}

const initialState: PortfolioState = { saves: [] }

const portfolioSlice = createSlice({
  name: 'portfolio',
  initialState,
  reducers: {
    /** The user made a change: it is shown before the server has answered. */
    portfolioSaveStarted: (
      state,
      action: PayloadAction<Omit<PortfolioSave, 'savedAt'>>,
    ) => {
      state.saves.push({ ...action.payload, savedAt: null })
    },
    /** The server stored it. `change` is what it wrote. */
    portfolioSaveStored: (
      state,
      action: PayloadAction<
        Pick<PortfolioSave, 'saveId' | 'change'> & { savedAt: number }
      >,
    ) => {
      const { saveId, change, savedAt } = action.payload
      const save = state.saves.find((other) => other.saveId === saveId)
      if (save) Object.assign(save, { change, savedAt })
    },
    /** It was refused or broke off: what was there before shows again. */
    portfolioSaveDropped: (state, action: PayloadAction<string>) => {
      state.saves = state.saves.filter(
        ({ saveId }) => saveId !== action.payload,
      )
    },
  },
})

export const {
  portfolioSaveStarted,
  portfolioSaveStored,
  portfolioSaveDropped,
} = portfolioSlice.actions

/**
 * The changes a page shows over the data it was sent with.
 *
 * A change the server stored before it read that data is in it already, and
 * the data may hold a newer one of another tab: it is left out. So is every
 * save before it, also one that nobody could confirm: saves are sent one
 * after another, and what it wrote, if anything, was there to be read.
 *
 * Called by {@link usePortfolio}.
 *
 * @param saves - `state.portfolio.saves`.
 * @param loadedAt - When the server began to read the page's data.
 * @returns The change of each repository; a later one covers an earlier one
 *   field by field.
 * @example
 * collectChanges([{ saveId: 'a', repositoryIds: [1], change: { stage: 'Active' }, savedAt: null }], loadedAt)
 * // => Map { 1 => { stage: 'Active' } }
 */
export function collectChanges(
  saves: readonly PortfolioSave[],
  loadedAt: number,
): ReadonlyMap<number, PortfolioChange> {
  const lastReadIndex = saves.findLastIndex(
    ({ savedAt }) => savedAt !== null && savedAt < loadedAt,
  )
  const changes = new Map<number, PortfolioChange>()
  for (const { repositoryIds, change } of saves.slice(lastReadIndex + 1)) {
    for (const id of repositoryIds) {
      changes.set(id, { ...changes.get(id), ...change })
    }
  }
  return changes
}

export default portfolioSlice.reducer
