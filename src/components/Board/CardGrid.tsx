'use client'

import { memo } from 'react'

import { ColumnCards, type ColumnCardsProps } from './ColumnCards'

/**
 * A board with one column, drawn without the column: its cards stand side by
 * side over the whole board, in the order of the column (issue #214).
 *
 * The cards still belong to that column in the database, so a second column
 * turns the board into a Kanban board again and nothing has to be moved.
 * Rendered by {@link KanbanBoard} in place of the columns. The name of the
 * column, its color and its menu are not shown: the board has a name of its
 * own, and its last column cannot be deleted (issue #169).
 *
 * @example
 * <CardGrid status={onlyColumn} cards={cards} onAddCard={onAddCard} />
 */
export const CardGrid = memo<ColumnCardsProps>((props) => (
  <div
    data-testid="card-grid"
    // Read by card-focus-target.ts, as on a column
    data-status-column-id={props.status.id}
  >
    {/* The cards are h3: without columns nothing stands between them and the
        name of the board */}
    <h2 className="sr-only">Repositories</h2>
    <ColumnCards {...props} layout="board" />
  </div>
))

CardGrid.displayName = 'CardGrid'
