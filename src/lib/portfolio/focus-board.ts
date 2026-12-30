/**
 * The rules of Focus Board: which repositories are on it, in which column a
 * stage stands, and what a drop or the button on a card makes of it.
 */

import type { PortfolioRepository, Stage } from './model'

/** Above this number in `Now` the page warns. It never refuses. */
export const NOW_LIMIT = 5

/** The columns from left to right, and the stage a card gets when it is dropped there. */
export const FOCUS_COLUMNS = [
  { name: 'Now', stageAfterDrop: 'Active' },
  { name: 'Waiting', stageAfterDrop: 'Waiting' },
  { name: 'Later', stageAfterDrop: 'Someday' },
  { name: 'Shipped', stageAfterDrop: 'Done' },
] as const satisfies readonly { name: string; stageAfterDrop: Stage }[]
export type FocusColumnName = (typeof FOCUS_COLUMNS)[number]['name']

/**
 * Whether Focus Board shows a repository: it has a card on a board, or it got
 * a stage.
 *
 * Called on the server by {@link loadPortfolio}, before the open work is
 * counted, and in the browser by {@link FocusBoard} after each change.
 *
 * @param repository - Its stage and its cards.
 * @returns Whether it belongs on the page. An archived one does: the page
 *   lists those under the columns.
 * @example
 * isOnFocusBoard({ stage: 'Active', cards: [] }) // => true
 * isOnFocusBoard({ stage: 'Inbox', cards: [] })  // => false
 */
export function isOnFocusBoard({
  stage,
  cards,
}: Pick<PortfolioRepository, 'stage' | 'cards'>): boolean {
  return cards.length > 0 || stage !== 'Inbox'
}

/**
 * The column a stage stands in. Called by {@link FocusBoard}.
 *
 * @param stage - The stage of the repository.
 * @returns The name of the column, `null` for `Archived`, which has none.
 * @example
 * readFocusColumn('Polish')   // => 'Now'
 * readFocusColumn('Inbox')    // => 'Later'
 * readFocusColumn('Archived') // => null
 */
export function readFocusColumn(stage: Stage): FocusColumnName | null {
  switch (stage) {
    case 'Active':
    case 'Polish':
      return 'Now'
    case 'Waiting':
      return 'Waiting'
    case 'Inbox':
    case 'Someday':
    case 'Paused':
    case 'Maintenance':
      return 'Later'
    case 'Done':
      return 'Shipped'
    case 'Archived':
      return null
  }
}

/**
 * The stage a dropped card gets. Called by {@link FocusBoard} when a drag
 * ends.
 *
 * @param stage - The stage it has.
 * @param columnName - Where it was dropped.
 * @returns The new stage, `null` when it stands in that column already: a
 *   card in `Polish` that is dropped on `Now` stays in `Polish`.
 * @example
 * readStageAfterDrop('Inbox', 'Now')  // => 'Active'
 * readStageAfterDrop('Polish', 'Now') // => null
 */
export function readStageAfterDrop(
  stage: Stage,
  columnName: FocusColumnName,
): Stage | null {
  if (readFocusColumn(stage) === columnName) return null
  return (
    FOCUS_COLUMNS.find(({ name }) => name === columnName)?.stageAfterDrop ??
    null
  )
}

/**
 * The next step of a repository on its way to being shipped: what the button
 * on its card says, and the stage it leads to. Called by {@link FocusCard}.
 *
 * @param stage - The stage it has.
 * @returns The label and the stage.
 * @example
 * readNextStep('Someday') // => { label: 'Start', stage: 'Active' }
 * readNextStep('Active')  // => { label: 'Polish', stage: 'Polish' }
 * readNextStep('Polish')  // => { label: 'Ship', stage: 'Done' }
 * readNextStep('Done')    // => { label: 'Reopen', stage: 'Active' }
 */
export function readNextStep(stage: Stage): { label: string; stage: Stage } {
  switch (stage) {
    case 'Active':
      return { label: 'Polish', stage: 'Polish' }
    case 'Polish':
      return { label: 'Ship', stage: 'Done' }
    case 'Done':
      return { label: 'Reopen', stage: 'Active' }
    default:
      return { label: 'Start', stage: 'Active' }
  }
}
