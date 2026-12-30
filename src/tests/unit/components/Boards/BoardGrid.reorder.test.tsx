/**
 * Component Tests: an order of the boards that is not saved
 *
 * The drag itself is dnd-kit's and runs in a browser
 * (e2e/logged-in/board-dnd.spec.ts). Here a stand-in for its context ends a
 * drag as the test says.
 *
 * @see src/components/Boards/BoardGrid.tsx
 */

import type { DndContextProps, DragEndEvent } from '@dnd-kit/core'
import type * as DndKit from '@dnd-kit/core'
import { act, render, screen } from '@testing-library/react'
import type { JSX } from 'react'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { BoardGrid } from '@/components/Boards/BoardGrid'
import { updateBoardPositions } from '@/lib/actions/board'
import type { Tables } from '@/lib/supabase/types'

const drag = vi.hoisted(() => ({
  end: (_event: DragEndEvent): void => undefined,
}))
vi.mock('@dnd-kit/core', async (importOriginal) => ({
  ...(await importOriginal<typeof DndKit>()),
  DndContext: ({ children, onDragEnd }: DndContextProps): JSX.Element => {
    if (onDragEnd) drag.end = onDragEnd
    return <>{children}</>
  },
  DragOverlay: () => null,
}))
vi.mock('@/lib/actions/board', () => ({ updateBoardPositions: vi.fn() }))
vi.mock('@/components/Boards/SortableBoardCard', () => ({
  SortableBoardCard: ({ board }: { board: Tables<'board'> }) => (
    <h2>{board.name}</h2>
  ),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const buildBoard = (id: string, position: number): Tables<'board'> => ({
  id,
  position,
  name: id,
  subtitle: null,
  user_id: 'user-1',
  is_favorite: false,
  settings: null,
  created_at: null,
  updated_at: null,
})

/** Drops one board on another, and waits for what the save does. */
const drop = async (id: string, onId: string): Promise<void> =>
  act(async () => {
    drag.end({ active: { id }, over: { id: onId } } as DragEndEvent)
  })
const shownOrder = (): string[] =>
  screen.getAllByRole('heading').map(({ textContent }) => textContent ?? '')

beforeEach(() => {
  vi.clearAllMocks()
  render(
    <BoardGrid
      initialBoards={['A', 'B', 'C'].map((id, index) => buildBoard(id, index))}
    />,
  )
})

// Value: protects=the list shows the order that is stored: a refused one goes back, and the user hears it; fails_when=the new order stays; why_new=the drag was tested for a save that works only; seam=dnd-kit and the action are stand-ins; no_claim=the drag
test('a refused order goes back', async () => {
  vi.mocked(updateBoardPositions).mockResolvedValue({
    success: false,
    error: 'Too many requests',
  })

  await drop('A', 'C')

  expect(shownOrder()).toEqual(['A', 'B', 'C'])
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'Failed to update board order',
  )
})

// Value: protects=as above for a request that breaks off, which may have been stored, so the user can look; fails_when=the rejection is not caught; why_new=issue #480; seam=as above; no_claim=as above
test('an order whose request breaks off goes back, with a way to look', async () => {
  vi.mocked(updateBoardPositions).mockRejectedValue(
    new Error('Failed to fetch'),
  )

  await drop('A', 'C')

  expect(shownOrder()).toEqual(['A', 'B', 'C'])
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'Could not confirm the order of your boards',
    expect.objectContaining({
      action: { label: 'Reload page', onClick: expect.any(Function) },
    }),
  )
})

// Value: protects=after two drags of which none was saved, the order is the one that is stored and not that of the first drag; fails_when=the second puts back what the screen had before it; why_new=found by the review of issue #480; seam=as above; no_claim=as above
test('two orders that are not saved go back to the one that is', async () => {
  // Arrange: the first is still on its way when the second is sent
  const answers: Array<() => void> = []
  vi.mocked(updateBoardPositions).mockImplementation(
    async () =>
      new Promise((resolve) => {
        answers.push(() => resolve({ success: false, error: 'Not now' }))
      }),
  )
  await drop('A', 'C')
  await drop('B', 'A')
  expect(shownOrder()).toEqual(['C', 'A', 'B'])

  // Act and assert: the first leaves the second alone
  await act(async () => answers[0]!())
  expect(shownOrder()).toEqual(['C', 'A', 'B'])
  await act(async () => answers[1]!())
  expect(shownOrder()).toEqual(['A', 'B', 'C'])
})

// Value: protects=as above when the first drag was saved: that order stays; fails_when=the order from before both comes back; why_new=as above; seam=as above; no_claim=as above
test('an order that is not saved goes back to the last one that was', async () => {
  vi.mocked(updateBoardPositions)
    .mockResolvedValueOnce({ success: true, data: undefined })
    .mockRejectedValueOnce(new Error('Failed to fetch'))

  await drop('A', 'C')
  await drop('B', 'A')

  expect(shownOrder()).toEqual(['B', 'C', 'A'])
})
