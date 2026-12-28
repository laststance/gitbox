/**
 * Unit Tests: CommentSection
 *
 * Closing the comment editor hides the field that had the keyboard. The
 * comment that comes back, or "Add comment" when nothing is left, takes it.
 * A click outside closes the editor too, and leaves the keyboard where the
 * click put it.
 *
 * @see src/components/Board/CommentSection.tsx
 */

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState, type ReactElement } from 'react'
import { describe, expect, test, vi } from 'vitest'

import type { CommentSaveOptions } from '@/components/Board/CommentInlineEdit'
import { CommentSection } from '@/components/Board/CommentSection'
import { TOASTER_ID } from '@/lib/constants/toast'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

/**
 * A card's comment, opened and closed the way RepoCard does.
 * @param initialComment - The comment the card already has.
 * @param onSend - Hears of each text that is sent to the server.
 * @returns The comment section.
 */
const CommentOnACard = memo(function CommentOnACard({
  initialComment,
  onSend,
}: {
  initialComment: string
  onSend?: (comment: string) => void
}): ReactElement {
  const [comment, setComment] = useState(initialComment)
  const [isEditing, setIsEditing] = useState(false)

  return (
    <CommentSection
      comment={comment}
      isEditing={isEditing}
      onStartEdit={(): void => setIsEditing(true)}
      onSave={async (value: string, options: CommentSaveOptions) => {
        onSend?.(value)
        setComment(value)
        if (options.closeOnSave) setIsEditing(false)
        return true
      }}
      onCancel={(): void => setIsEditing(false)}
      onColorChange={(): void => undefined}
      onDelete={(): void => setComment('')}
    />
  )
})

describe('CommentSection', () => {
  // Value: protects=Escape in the comment editor leaves the keyboard on that comment, so the next key is not taken from the top of the board; fails_when=the editor closes and the focus is on the page; why_new=hiding the editor dropped the focus; seam=none; no_claim=a browser taking the focus two frames later (a story would see that)
  test('puts the keyboard back on the comment when Escape closes the editor', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="ship the focus" />)
    await user.click(screen.getByTestId('comment-display'))
    expect(screen.getByTestId('comment-textarea')).toHaveFocus()

    // Act
    await user.keyboard('{Escape}')

    // Assert
    expect(screen.getByTestId('comment-display')).toHaveFocus()
  })

  // Value: protects=Escape in an empty comment's editor leaves the keyboard on "Add comment"; fails_when=the placeholder is not focused and the next key starts from the page; why_new=the empty comment is a different element from the editor; seam=none; no_claim=a browser taking the focus two frames later
  test('puts the keyboard on Add comment when Escape closes an empty editor', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="" />)
    await user.click(screen.getByTestId('comment-empty-state'))
    expect(screen.getByTestId('comment-textarea')).toHaveFocus()

    // Act
    await user.keyboard('{Escape}')

    // Assert
    expect(screen.getByTestId('comment-empty-state')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Add comment' })).toBeVisible()
  })

  // Value: protects=Enter, which saves and closes the editor, leaves the keyboard on the comment that was just saved; fails_when=the comment is saved and the focus is on the page; why_new=Enter closes the editor the same way Escape does; seam=none; no_claim=the server (the save stays on the card)
  test('puts the keyboard back on the comment when Enter saves it', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="ship the focus" />)
    await user.click(screen.getByTestId('comment-display'))
    await user.type(screen.getByTestId('comment-textarea'), ' today')

    // Act
    await user.keyboard('{Enter}')

    // Assert
    expect(screen.getByTestId('comment-display')).toHaveFocus()
    expect(screen.getByTestId('comment-text')).toHaveTextContent(
      'ship the focus today',
    )
  })

  // Value: protects=the save button leaves the keyboard on the comment; fails_when=the button closes the editor and the focus is on the page; why_new=the save button is the third way the editor closes; seam=none; no_claim=the server
  test('puts the keyboard back on the comment when its save button closes the editor', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="ship the focus" />)
    await user.click(screen.getByTestId('comment-display'))
    await user.type(screen.getByTestId('comment-textarea'), ' today')

    // Act
    await user.click(screen.getByTestId('comment-save-btn'))

    // Assert
    expect(screen.getByTestId('comment-display')).toHaveFocus()
  })

  // Value: protects=in Safari too the save button leaves the keyboard on the comment and says "Comment saved"; fails_when=the press takes the focus out of the field: Safari gives it to the card and not to the button, so the field saves in silence and the comment does not get the keyboard back; why_new=the other test passes in a browser that focuses a pressed button; seam=none; no_claim=Safari itself
  test('leaves the keyboard in the field while its save button is pressed', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="ship the focus" />)
    await user.click(screen.getByTestId('comment-display'))

    // Act
    await user.pointer({
      keys: '[MouseLeft>]',
      target: screen.getByTestId('comment-save-btn'),
    })

    // Assert
    expect(screen.getByTestId('comment-textarea')).toHaveFocus()
  })

  // Value: protects=saving a comment down to nothing leaves the keyboard on "Add comment", which is the control that replaced the text; fails_when=the text's element is gone and the focus is on the page; why_new=an emptied comment swaps the focused control for the placeholder; seam=none; no_claim=the server
  test('puts the keyboard on Add comment when the saved comment is empty', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<CommentOnACard initialComment="ship the focus" />)
    await user.click(screen.getByTestId('comment-display'))
    await user.clear(screen.getByTestId('comment-textarea'))

    // Act
    await user.keyboard('{Enter}')

    // Assert
    expect(screen.getByTestId('comment-empty-state')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Add comment' })).toBeVisible()
  })

  describe('a click outside the open editor', () => {
    // Value: protects=a click beside the editor closes it, and an empty editor sends nothing; fails_when=the editor stays open until Enter or Escape, or an empty comment is written; why_new=leaving the field saved the text and left the editor open; seam=none; no_claim=what the click does to the element it lands on (the e2e spec sees that)
    test('closes an editor nobody typed in and sends nothing', async () => {
      // Arrange
      const user = userEvent.setup()
      const onSend = vi.fn()
      render(
        <>
          <CommentOnACard initialComment="" onSend={onSend} />
          <p>The board</p>
        </>,
      )
      await user.click(screen.getByTestId('comment-empty-state'))
      expect(screen.getByTestId('comment-inline-edit')).toBeVisible()

      // Act
      await user.click(screen.getByText('The board'))

      // Assert
      expect(screen.getByTestId('comment-inline-edit')).not.toBeVisible()
      expect(screen.getByRole('button', { name: 'Add comment' })).toBeVisible()
      expect(onSend).not.toHaveBeenCalled()
    })

    // Value: protects=typed text is on the card after a click outside, and is sent once; fails_when=the click drops the text, or leaving the field and the click both send it; why_new=the field saves when it is left and the click closes after that; seam=none; no_claim=the server
    test('sends the typed text once and shows it on the card', async () => {
      // Arrange
      const user = userEvent.setup()
      const onSend = vi.fn()
      render(
        <>
          <CommentOnACard initialComment="ship it" onSend={onSend} />
          <p>The board</p>
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))
      await user.type(screen.getByTestId('comment-textarea'), ' today')

      // Act
      await user.click(screen.getByText('The board'))

      // Assert
      expect(screen.getByTestId('comment-inline-edit')).not.toBeVisible()
      expect(screen.getByTestId('comment-display')).toHaveTextContent(
        'ship it today',
      )
      expect(onSend.mock.calls).toEqual([['ship it today']])
    })

    // Value: protects=a field the user clicks keeps the keyboard when the comment editor closes; fails_when=the closing editor pulls the focus back to the comment, so the next letters are lost; why_new=every other way to close gives the focus to the comment; seam=none; no_claim=none
    test('leaves the keyboard in the field that was clicked', async () => {
      // Arrange
      const user = userEvent.setup()
      render(
        <>
          <CommentOnACard initialComment="ship it" />
          <input aria-label="Search" />
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))

      // Act
      await user.click(screen.getByRole('textbox', { name: 'Search' }))

      // Assert
      expect(screen.getByTestId('comment-inline-edit')).not.toBeVisible()
      expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus()
    })

    // Value: protects=text that is too long to be saved stays in sight; fails_when=the editor closes over 2,001 characters that were never sent; why_new=a click outside is the first way to close that the limit has to stop without a disabled button; seam=none; no_claim=none
    test('leaves the editor open while the text is over the limit', async () => {
      // Arrange
      const user = userEvent.setup()
      const onSend = vi.fn()
      render(
        <>
          <CommentOnACard initialComment="ship it" onSend={onSend} />
          <p>The board</p>
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))
      fireEvent.change(screen.getByTestId('comment-textarea'), {
        target: { value: 'x'.repeat(2001) },
      })

      // Act
      await user.click(screen.getByText('The board'))

      // Assert
      expect(screen.getByTestId('comment-textarea')).toBeVisible()
      expect(screen.getByTestId('character-counter')).toHaveTextContent(
        '2001/2000',
      )
      expect(onSend).not.toHaveBeenCalled()
    })

    // Value: protects=selecting the text with a mouse that is let go outside the editor keeps it open; fails_when=the click the browser sends to the common parent counts as one outside; why_new=a click tells where the press ended, not where it began; seam=none; no_claim=none
    test('does not take a selection that ends outside for one', async () => {
      // Arrange
      const user = userEvent.setup()
      render(
        <>
          <CommentOnACard initialComment="ship it" />
          <p>The board</p>
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))

      // Act: pressed in the field, let go on the board
      await user.pointer([
        {
          keys: '[MouseLeft>]',
          target: screen.getByTestId('comment-textarea'),
        },
        { target: screen.getByText('The board') },
        { keys: '[/MouseLeft]' },
      ])
      fireEvent.click(document.body, { detail: 1 })

      // Assert
      expect(screen.getByTestId('comment-textarea')).toBeVisible()
    })

    // Value: protects=a key on a button of the board leaves the editor open, also after a drag; fails_when=the press that began the drag, whose click dnd-kit stops, is paired with the click a key sends later; why_new=a press without a click was remembered until the next press; seam=the press stands in for the drag; no_claim=the drag itself (e2e/logged-in/what-starts-a-drag.spec.ts)
    test('does not take a key on a button for one after a drag', async () => {
      // Arrange
      const user = userEvent.setup()
      const onPress = vi.fn()
      render(
        <>
          <CommentOnACard initialComment="ship it" />
          <p>The board</p>
          <button type="button" onClick={onPress}>
            Open note
          </button>
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))
      fireEvent.pointerDown(screen.getByText('The board'))

      // Act
      screen.getByRole('button', { name: 'Open note' }).focus()
      await user.keyboard('{Enter}')

      // Assert
      expect(onPress).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('comment-textarea')).toBeVisible()
    })

    // Value: protects=a toast can be closed while a comment is being typed; fails_when=a press on a toast counts as one on the board and closes the editor, whose field still has the focus; why_new=dialogs leave presses on toasts alone, and the editor is no dialog; seam=the element of ThemedToaster stands in by its id; no_claim=the toasts themselves
    test('does not take a press on a toast for one', async () => {
      // Arrange
      const user = userEvent.setup()
      render(
        <>
          <CommentOnACard initialComment="ship it" />
          <div id={TOASTER_ID}>
            <button type="button">Close toast</button>
          </div>
        </>,
      )
      await user.click(screen.getByTestId('comment-display'))

      // Act
      await user.click(screen.getByRole('button', { name: 'Close toast' }))

      // Assert
      expect(screen.getByTestId('comment-textarea')).toBeVisible()
    })
  })
})
