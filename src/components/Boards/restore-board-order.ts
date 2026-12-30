import type { Tables } from '@/lib/supabase/types'

type Board = Tables<'board'>

/**
 * Puts the boards back into an earlier order, and changes nothing else: a board
 * can have been renamed, starred or deleted while the new order was on its way.
 *
 * Called by {@link BoardGrid} when an order was not saved.
 *
 * @param earlier - The boards before the drag, in their order.
 * @param current - The boards on the screen now.
 * @returns The boards of `current` in the order of `earlier`.
 * @example
 * restoreBoardOrder([a, b], [b, { ...a, name: 'New' }]) // => [{ ...a, name: 'New' }, b]
 */
export function restoreBoardOrder(
  earlier: readonly Board[],
  current: readonly Board[],
): Board[] {
  const currentById = new Map(current.map((board) => [board.id, board]))
  return earlier.flatMap(({ id, position }) => {
    const board = currentById.get(id)
    // Deleted meanwhile
    return board ? [{ ...board, position }] : []
  })
}
