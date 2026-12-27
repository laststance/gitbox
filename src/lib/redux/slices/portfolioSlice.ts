/**
 * Portfolio Slice
 *
 * The stages, priorities, next actions and notes saved, and the v1 plans marked
 * done, since the browser loaded the app, in the order they were made. A page
 * shows them over what the server sent. They live here and not in the page,
 * because Back shows a page with the data it had before: a stage saved on
 * another page, or on this one before leaving it, would be the old one again.
 *
 * Not persisted: a page that is loaded anew reads them from the database.
 */

import type { PayloadAction } from '@reduxjs/toolkit'
import { createSlice } from '@reduxjs/toolkit'

import type {
  PortfolioChange,
  PortfolioRepository,
} from '@/lib/portfolio/model'

/**
 * What a save changes on the page: the entry of a repository, its note and its
 * links ({@link useRepositoryNote}), or its v1 plan ({@link useV1DoneOffer}).
 */
type ShownChange = PortfolioChange &
  Partial<Pick<PortfolioRepository, 'note' | 'links' | 'v1Plan'>>

/** One change for one or many repositories. */
export interface PortfolioSave {
  saveId: string
  /** GitHub's repository ids. */
  repositoryIds: number[]
  change: ShownChange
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
 * save before it in the same queue ({@link readQueue}), also one that nobody
 * could confirm: what it wrote, if anything, was there to be read.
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
): ReadonlyMap<number, ShownChange> {
  const lastReadIndexByQueue = new Map<string, number>()
  for (const [index, save] of saves.entries()) {
    if (save.savedAt !== null && save.savedAt < loadedAt) {
      lastReadIndexByQueue.set(readQueue(save), index)
    }
  }

  const changes = new Map<number, ShownChange>()
  for (const [index, save] of saves.entries()) {
    // The page's data holds it, or nothing of it was stored
    if (index <= (lastReadIndexByQueue.get(readQueue(save)) ?? -1)) continue
    for (const id of save.repositoryIds) {
      changes.set(id, { ...changes.get(id), ...save.change })
    }
  }
  return changes
}

/**
 * Names the queue a save was sent in. One is sent after the one before it was
 * answered: all entries in one queue, and the notes and the v1 plan of each
 * repository in one of their own. So a stored stage says nothing about a note
 * on its way.
 */
function readQueue({ change, repositoryIds }: PortfolioSave): string {
  if (change.v1Plan !== undefined) return `v1 plan of ${repositoryIds[0]}`
  return change.note === undefined ? 'entries' : `note of ${repositoryIds[0]}`
}

export default portfolioSlice.reducer
