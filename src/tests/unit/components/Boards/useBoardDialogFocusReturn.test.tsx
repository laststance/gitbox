/**
 * Component Tests: where the focus goes after the last board is deleted
 *
 * The other ways are in `e2e/logged-in/board-dialog-focus.spec.ts`: a browser
 * takes the focus from elements that this DOM leaves it on. This one would
 * empty the boards of the user all specs share.
 *
 * @see src/components/Boards/useBoardDialogFocusReturn.ts
 */

import { act, render, screen } from '@testing-library/react'
import Link from 'next/link'
import { memo } from 'react'
import { expect, test } from 'vitest'

import { useBoardDialogFocusReturn } from '@/components/Boards/useBoardDialogFocusReturn'

const TheOnlyBoard = memo(function TheOnlyBoard({
  onClosing,
}: {
  onClosing: (closeAfterDeletion: () => void) => void
}) {
  const { menuButtonRef, rememberSuccessor, handleCloseAutoFocus } =
    useBoardDialogFocusReturn('board-1')
  return (
    <main>
      <Link href="/boards/new">Create Board</Link>
      <Link href="/board/board-1" data-board-link="board-1">
        Open board Work
      </Link>
      <button
        ref={menuButtonRef}
        onClick={() =>
          onClosing(() => {
            rememberSuccessor()
            handleCloseAutoFocus(new Event('closeAutoFocus'))
          })
        }
      >
        Open menu for Work
      </button>
    </main>
  )
})

// Value: protects=who deleted their only board stands on the way to a new one; fails_when=the focus stays with the board that is gone; why_new=issue #493; seam=the dialog is a call of its handler; no_claim=the order of Radix' events
test('Create Board has the focus when no board is left', async () => {
  // Arrange
  let closeAfterDeletion: () => void = () => undefined
  render(<TheOnlyBoard onClosing={(close) => (closeAfterDeletion = close)} />)
  await act(async () => screen.getByRole('button').click())

  // Act
  closeAfterDeletion()

  // Assert
  expect(screen.getByRole('link', { name: 'Create Board' })).toHaveFocus()
})
