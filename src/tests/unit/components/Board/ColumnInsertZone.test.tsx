/**
 * Component Tests: ColumnInsertZone
 *
 * Whether a column is over the zone is told by dnd-kit, which a stand-in
 * answers for here. The drag runs in a browser
 * (e2e/logged-in/column-drop-zones.spec.ts).
 *
 * @see src/components/Board/ColumnInsertZone.tsx
 */

import type * as DndKit from '@dnd-kit/core'
import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { ColumnInsertZone } from '@/components/Board/ColumnInsertZone'

const drop = vi.hoisted(() => ({ isOver: false }))
vi.mock('@dnd-kit/core', async (importOriginal) => ({
  ...(await importOriginal<typeof DndKit>()),
  useDroppable: () => ({ isOver: drop.isOver, setNodeRef: vi.fn() }),
}))

// Value: protects=who drags a column reads what a release does here, and which cells are free; fails_when=the zone says the same in both cases; why_new=the zone was drawn in stories only, without a column over it; seam=dnd-kit's answer is a stand-in; no_claim=that the words can be read over a column, which was looked at in a browser
test('says what a release does while a column is over it', () => {
  drop.isOver = false
  const { unmount } = render(<ColumnInsertZone gridRow={0} gridCol={1} />)
  expect(screen.getByText('Empty slot')).toBeVisible()
  expect(screen.queryByText('Drop here to insert')).toBeNull()
  unmount()

  drop.isOver = true
  render(<ColumnInsertZone gridRow={0} gridCol={1} />)
  expect(screen.getByText('Drop here to insert')).toBeVisible()
  expect(screen.queryByText('Empty slot')).toBeNull()
})
