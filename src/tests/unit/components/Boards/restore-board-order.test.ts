/**
 * Unit Tests: restoreBoardOrder
 *
 * @see src/components/Boards/restore-board-order.ts
 */

import { expect, test } from 'vitest'

import { restoreBoardOrder } from '@/components/Boards/restore-board-order'
import type { Tables } from '@/lib/supabase/types'

const buildBoard = (id: string, position: number): Tables<'board'> => ({
  id,
  position,
  name: `Board ${id}`,
  subtitle: null,
  user_id: 'user-1',
  is_favorite: false,
  settings: null,
  created_at: null,
  updated_at: null,
})

// Value: protects=a board that was renamed or deleted while a new order was on its way stays renamed or deleted when that order is not saved; fails_when=the boards from before the drag are put back whole; why_new=found by the review of issue #480; seam=none; no_claim=that the order is put back at all (board-dnd.spec.ts)
test('takes the order from before and keeps what was changed since', () => {
  const [a, b, c] = [buildBoard('a', 0), buildBoard('b', 1), buildBoard('c', 2)]

  const restored = restoreBoardOrder(
    [a, b, c],
    [
      { ...c, position: 0 },
      { ...a, position: 1, name: 'Renamed', is_favorite: true },
    ],
  )

  expect(restored).toEqual([{ ...a, name: 'Renamed', is_favorite: true }, c])
})
