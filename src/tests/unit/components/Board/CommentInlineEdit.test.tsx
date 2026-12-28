/**
 * Unit Test: CommentInlineEdit Component
 *
 * Test targets:
 * - Textarea rendering and initial value
 * - Character counter display and warning states
 * - Save/Cancel functionality
 * - Keyboard shortcuts (Enter, Escape)
 * - Auto-save on blur
 * - Presses in the editor that the card around it must not take for a drag
 */

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import { CommentInlineEdit } from '@/components/Board/CommentInlineEdit'
import { mayStartDrag } from '@/lib/utils/may-start-drag'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// Mock CommentDisplay for constants
vi.mock('@/components/Board/CommentDisplay', () => ({
  COMMENT_CARD_COLORS: {
    neutral: 'bg-muted/50 border border-border',
    blue: 'bg-blue-100 border border-blue-300',
    green: 'bg-green-100 border border-green-300',
    orange: 'bg-orange-100 border border-orange-300',
    pink: 'bg-pink-100 border border-pink-300',
    purple: 'bg-purple-100 border border-purple-300',
    yellow: 'bg-yellow-100 border border-yellow-300',
  },
  DEFAULT_COMMENT_STYLE: {
    borderColor: 'neutral',
    fontSize: 'sm',
    fontWeight: 'normal',
  },
}))

describe('CommentInlineEdit', () => {
  const mockOnSave = vi.fn()
  const mockOnCancel = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockOnSave.mockResolvedValue(true)
  })

  afterEach(async () => {
    // Flush pending promises and timers
    await act(async () => {
      vi.runAllTimers()
    })
    vi.useRealTimers()
  })

  const defaultProps = {
    initialValue: 'Initial comment',
    onSave: mockOnSave,
    onCancel: mockOnCancel,
  }

  describe('Basic Rendering', () => {
    test('should render textarea with initial value', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      const textarea = screen.getByTestId('comment-textarea')
      expect(textarea).toHaveValue('Initial comment')
    })

    test('should render character counter', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      expect(screen.getByTestId('character-counter')).toHaveTextContent(
        '15/2000',
      )
    })

    test('should render save button', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      expect(screen.getByTestId('comment-save-btn')).toBeInTheDocument()
    })

    test('Save uses the page text color so it stays readable on a comment tint', () => {
      // Arrange
      render(<CommentInlineEdit {...defaultProps} />)

      // Act
      const save = screen.getByTestId('comment-save-btn')

      // Assert
      expect(save).toBeVisible()
      expect(save).toHaveClass('text-foreground')
      expect(save).not.toHaveClass('text-primary')
      expect(save).not.toHaveClass('text-link')
    })

    test('should auto-focus textarea by default', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      const textarea = screen.getByTestId('comment-textarea')
      expect(document.activeElement).toBe(textarea)
    })

    test('should not auto-focus when autoFocus is false', () => {
      render(<CommentInlineEdit {...defaultProps} autoFocus={false} />)

      const textarea = screen.getByTestId('comment-textarea')
      expect(document.activeElement).not.toBe(textarea)
    })
  })

  describe('Character Counter States', () => {
    test('should show normal counter when under warning threshold', () => {
      render(
        <CommentInlineEdit {...defaultProps} initialValue={'a'.repeat(100)} />,
      )

      const counter = screen.getByTestId('character-counter')
      expect(counter).toHaveTextContent('100/2000')
      expect(counter).toHaveClass('text-foreground/70')
    })

    test('should show warning color when at warning threshold (270+)', () => {
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={300}
          initialValue={'a'.repeat(270)}
        />,
      )

      // Orange on a chip of the page background: no warning color passes
      // 4.5:1 on every comment tint (comment-counter-contrast.test.ts)
      const counter = screen.getByTestId('character-counter')
      expect(counter).toHaveTextContent('270/300')
      expect(counter).toHaveClass('bg-background', 'text-warning')
    })

    test('should show error color when over limit (300+)', () => {
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={300}
          initialValue={'a'.repeat(310)}
        />,
      )

      // The label on a destructive fill: red text on a comment tint drops
      // to 3.0:1 (comment-counter-contrast.test.ts)
      const counter = screen.getByTestId('character-counter')
      expect(counter).toHaveTextContent('310/300')
      expect(counter).toHaveClass('bg-destructive text-destructive-foreground')
      expect(counter).not.toHaveClass('text-destructive')
    })

    test('keeps the comment readable over the limit: the typed text does not turn red and the field is marked invalid', () => {
      // Arrange
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={300}
          initialValue={'a'.repeat(310)}
        />,
      )

      // Act
      const textarea = screen.getByTestId('comment-textarea')

      // Assert
      expect(textarea).not.toHaveClass('text-destructive')
      expect(textarea).toHaveAttribute('aria-invalid', 'true')
    })

    test('does not mark the field invalid while the comment fits', () => {
      // Arrange
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={300}
          initialValue={'a'.repeat(300)}
        />,
      )

      // Act
      const textarea = screen.getByTestId('comment-textarea')

      // Assert
      expect(textarea).toHaveAttribute('aria-invalid', 'false')
    })

    test('a screen reader reads the counter with the field', () => {
      // Arrange
      render(
        <CommentInlineEdit {...defaultProps} initialValue={'a'.repeat(100)} />,
      )

      // Act
      const textarea = screen.getByTestId('comment-textarea')

      // Assert
      expect(textarea).toHaveAccessibleDescription('100/2000')
    })

    test('should support custom maxLength', () => {
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={100}
          initialValue={'a'.repeat(50)}
        />,
      )

      const counter = screen.getByTestId('character-counter')
      expect(counter).toHaveTextContent('50/100')
    })
  })

  describe('Save Functionality', () => {
    test('should call onSave with closeOnSave:true when save button is clicked', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} />)

      // Change value first
      const textarea = screen.getByTestId('comment-textarea')
      await user.clear(textarea)
      await user.type(textarea, 'New comment')

      await user.click(screen.getByTestId('comment-save-btn'))

      await waitFor(() => {
        expect(mockOnSave).toHaveBeenCalledWith('New comment', {
          closeOnSave: true,
        })
      })
    })

    test('should not save when value has not changed', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} />)

      await user.click(screen.getByTestId('comment-save-btn'))

      expect(mockOnSave).not.toHaveBeenCalled()
      expect(mockOnCancel).toHaveBeenCalled()
    })

    test('should disable save button when over character limit', () => {
      render(
        <CommentInlineEdit
          {...defaultProps}
          maxLength={300}
          initialValue={'a'.repeat(310)}
        />,
      )

      const saveBtn = screen.getByTestId('comment-save-btn')
      expect(saveBtn).toBeDisabled()
    })

    test.each([
      { answer: 'says that the comment is saved', isStored: true, toasts: 1 },
      { answer: 'does not say so', isStored: false, toasts: 0 },
    ])(
      '$answer once the server answered that it is stored: $isStored',
      async ({ isStored, toasts }) => {
        // Arrange
        let answer = (_isStored: boolean): void => undefined
        mockOnSave.mockReturnValue(
          new Promise<boolean>((resolve) => {
            answer = resolve
          }),
        )
        render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)
        fireEvent.change(screen.getByTestId('comment-textarea'), {
          target: { value: 'Changed' },
        })

        // Act
        fireEvent.click(screen.getByTestId('comment-save-btn'))
        const toastsBeforeTheAnswer = vi.mocked(toast.success).mock.calls.length
        await act(async () => answer(isStored))

        // Assert
        expect(toastsBeforeTheAnswer).toBe(0)
        expect(toast.success).toHaveBeenCalledTimes(toasts)
      },
    )

    test('takes a second text while the first is still being saved', () => {
      // Arrange: the first save gets no answer
      mockOnSave.mockReturnValue(new Promise(() => undefined))
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'first text' } })
      fireEvent.blur(textarea)

      // Act
      fireEvent.change(textarea, { target: { value: 'second text' } })
      fireEvent.blur(textarea)

      // Assert
      expect(textarea).toBeEnabled()
      expect(mockOnSave).toHaveBeenLastCalledWith('second text', {
        closeOnSave: false,
      })
    })
  })

  describe('Keyboard Shortcuts', () => {
    test('should save and close when Enter is pressed (without Shift)', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)

      const textarea = screen.getByTestId('comment-textarea')
      await user.clear(textarea)
      await user.type(textarea, 'New value{Enter}')

      await waitFor(() => {
        expect(mockOnSave).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({ closeOnSave: true }),
        )
      })
    })

    test('should allow newlines when Shift+Enter is pressed', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} />)

      const textarea = screen.getByTestId('comment-textarea')
      await user.clear(textarea)
      await user.type(textarea, 'Line 1{Shift>}{Enter}{/Shift}Line 2')

      expect(textarea).toHaveValue('Line 1\nLine 2')
      expect(mockOnSave).not.toHaveBeenCalled()
    })

    test('should cancel when Escape is pressed', async () => {
      render(<CommentInlineEdit {...defaultProps} />)

      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.keyDown(textarea, { key: 'Escape' })

      expect(mockOnCancel).toHaveBeenCalled()
    })
  })

  describe('Inside a draggable card', () => {
    // Value: protects=a press on the counter of the editor does not pick up the card that holds it; fails_when=the editor loses its data-no-drag mark, the one thing the drag sensors of the board know its box by; why_new=the test before pinned a stopped pointerdown, an event no sensor of the board listens for; seam=the editor inside an element that asks mayStartDrag, with React events; no_claim=the board in a browser, see e2e/logged-in/what-starts-a-drag.spec.ts
    test('keeps a press on its counter from picking up the card that holds it', () => {
      // Arrange
      const answers: boolean[] = []
      render(
        <div onMouseDown={(event) => answers.push(mayStartDrag(event))}>
          <CommentInlineEdit {...defaultProps} />
        </div>,
      )

      // Act
      fireEvent.mouseDown(screen.getByTestId('character-counter'))

      // Assert
      expect(answers).toEqual([false])
    })

    // Value: protects=a press on the edge of the editor, between its field and its counter, does not pick up the card; fails_when=the mark sits on the field or the counter and not on the box around them; why_new=the box is neither a field nor a button, so only the mark covers it; seam=the editor inside an element that asks mayStartDrag, with React events; no_claim=the board in a browser
    test('keeps a press on its own box from picking up the card that holds it', () => {
      // Arrange
      const answers: boolean[] = []
      render(
        <div onMouseDown={(event) => answers.push(mayStartDrag(event))}>
          <CommentInlineEdit {...defaultProps} />
        </div>,
      )

      // Act
      fireEvent.mouseDown(screen.getByTestId('comment-inline-edit'))

      // Assert
      expect(answers).toEqual([false])
    })
  })

  describe('Auto-save on Blur', () => {
    test('should auto-save when focus is lost', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)

      const textarea = screen.getByTestId('comment-textarea')
      await user.clear(textarea)
      await user.type(textarea, 'Changed')

      // Blur the textarea
      fireEvent.blur(textarea)

      await waitFor(() => {
        expect(mockOnSave).toHaveBeenCalledWith('Changed', {
          closeOnSave: false,
        })
      })
    })

    test('should not auto-save if focus moves to save button', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)

      const textarea = screen.getByTestId('comment-textarea')
      await user.clear(textarea)
      await user.type(textarea, 'Changed')

      const saveBtn = screen.getByTestId('comment-save-btn')

      // Simulate blur with relatedTarget being the save button
      fireEvent.blur(textarea, { relatedTarget: saveBtn })

      // onSave should not be called from blur
      expect(mockOnSave).not.toHaveBeenCalled()
    })

    test('saves again when the focus is lost after an earlier Escape', () => {
      // Arrange: the editor stays on the page while it is closed
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'given up' } })
      fireEvent.keyDown(textarea, { key: 'Escape' })
      fireEvent.blur(textarea)
      const shownAfterEscape = (textarea as HTMLTextAreaElement).value

      // Act
      fireEvent.focus(textarea)
      fireEvent.change(textarea, { target: { value: 'typed later' } })
      fireEvent.blur(textarea)

      // Assert
      expect(shownAfterEscape).toBe('Original')
      expect(mockOnSave.mock.calls).toEqual([
        ['typed later', { closeOnSave: false }],
      ])
    })

    test('saves once when Enter closes the editor and the field loses the focus', () => {
      // Arrange
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'typed here' } })

      // Act: the card has not drawn the new comment yet
      fireEvent.keyDown(textarea, { key: 'Enter' })
      fireEvent.blur(textarea)

      // Assert
      expect(mockOnSave.mock.calls).toEqual([
        ['typed here', { closeOnSave: true }],
      ])
    })

    test('should not auto-save after Escape is pressed', async () => {
      render(<CommentInlineEdit {...defaultProps} initialValue="Original" />)

      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'Changed' } })

      // Press Escape first
      fireEvent.keyDown(textarea, { key: 'Escape' })

      // Then blur
      fireEvent.blur(textarea)

      // onCancel should be called, not onSave
      expect(mockOnCancel).toHaveBeenCalled()
      expect(mockOnSave).not.toHaveBeenCalled()
    })
  })

  describe('Style Configuration', () => {
    test('should apply custom border color style', () => {
      render(
        <CommentInlineEdit {...defaultProps} style={{ borderColor: 'blue' }} />,
      )

      const container = screen.getByTestId('comment-inline-edit')
      expect(container).toHaveClass('bg-blue-100')
    })

    test('should apply default neutral style when no style provided', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      const container = screen.getByTestId('comment-inline-edit')
      expect(container).toHaveClass('bg-muted/50')
    })
  })

  describe('Accessibility', () => {
    test('should have accessible save button with aria-label', () => {
      render(<CommentInlineEdit {...defaultProps} />)

      expect(screen.getByLabelText('Save comment')).toBeInTheDocument()
    })

    test('should have placeholder text for empty textarea', () => {
      render(<CommentInlineEdit {...defaultProps} initialValue="" />)

      const textarea = screen.getByTestId('comment-textarea')
      expect(textarea).toHaveAttribute('placeholder', 'Add a comment...')
    })
  })

  describe('Edge Cases', () => {
    test('should handle empty initial value', () => {
      render(<CommentInlineEdit {...defaultProps} initialValue="" />)

      expect(screen.getByTestId('character-counter')).toHaveTextContent(
        '0/2000',
      )
    })

    test('should handle whitespace-only input', async () => {
      const user = userEvent.setup()
      render(<CommentInlineEdit {...defaultProps} initialValue="" />)

      const textarea = screen.getByTestId('comment-textarea')
      await user.type(textarea, '   ')

      await user.click(screen.getByTestId('comment-save-btn'))

      await waitFor(() => {
        expect(mockOnSave).toHaveBeenCalledWith('   ', { closeOnSave: true })
      })
    })

    test('should apply custom className', () => {
      render(<CommentInlineEdit {...defaultProps} className="custom-class" />)

      const container = screen.getByTestId('comment-inline-edit')
      expect(container).toHaveClass('custom-class')
    })
  })

  describe('a comment that changes while the editor is on the page', () => {
    test('an editor nobody typed in follows the new text, and leaving it saves nothing', () => {
      // Arrange
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )

      // Act: another tab wrote the comment
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="newer text" />,
      )
      fireEvent.blur(screen.getByTestId('comment-textarea'))

      // Assert
      expect(screen.getByTestId('comment-textarea')).toHaveValue('newer text')
      expect(defaultProps.onSave).not.toHaveBeenCalled()
    })

    test('typed text stays in the editor', () => {
      // Arrange
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      fireEvent.change(screen.getByTestId('comment-textarea'), {
        target: { value: 'typed here' },
      })

      // Act
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="newer text" />,
      )

      // Assert
      expect(screen.getByTestId('comment-textarea')).toHaveValue('typed here')
    })

    test('an editor that followed another tab follows it back to the text from before its own save', async () => {
      // Arrange: saved here, then another tab wrote a text of its own
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      fireEvent.change(screen.getByTestId('comment-textarea'), {
        target: { value: 'typed here' },
      })
      fireEvent.blur(screen.getByTestId('comment-textarea'))
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )
      await act(async () => undefined)
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="newer text" />,
      )

      // Act: the other tab puts the first text back
      rerender(<CommentInlineEdit {...defaultProps} initialValue="old text" />)

      // Assert
      expect(screen.getByTestId('comment-textarea')).toHaveValue('old text')
    })

    test('an editor follows another tab back to the first text once its own save is stored', async () => {
      // Arrange: leaving the editor would save the old text over that one
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      fireEvent.change(screen.getByTestId('comment-textarea'), {
        target: { value: 'typed here' },
      })
      fireEvent.blur(screen.getByTestId('comment-textarea'))
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )
      await act(async () => undefined)

      // Act
      rerender(<CommentInlineEdit {...defaultProps} initialValue="old text" />)

      // Assert
      expect(screen.getByTestId('comment-textarea')).toHaveValue('old text')
    })

    test.each([
      { shown: 'old text', from: 'before both saves' },
      { shown: 'written elsewhere', from: 'another tab' },
    ])(
      'typed text stays in the editor when its save is not stored and the board shows the text of $from',
      async ({ shown }) => {
        // Arrange: the first of two saves is stored, the second is not
        mockOnSave.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
        const { rerender } = render(
          <CommentInlineEdit {...defaultProps} initialValue="old text" />,
        )
        const textarea = screen.getByTestId('comment-textarea')
        fireEvent.change(textarea, { target: { value: 'first text' } })
        fireEvent.blur(textarea)
        rerender(
          <CommentInlineEdit {...defaultProps} initialValue="first text" />,
        )
        fireEvent.change(textarea, { target: { value: 'second text' } })
        fireEvent.blur(textarea)
        rerender(
          <CommentInlineEdit {...defaultProps} initialValue="second text" />,
        )
        await act(async () => undefined)

        // Act
        rerender(<CommentInlineEdit {...defaultProps} initialValue={shown} />)

        // Assert
        expect(textarea).toHaveValue('second text')
      },
    )

    test.each([
      {
        way: 'a click outside',
        leave: (): void => {
          fireEvent.pointerDown(document.body)
          fireEvent.click(document.body, { detail: 1 })
        },
        closeOnSave: true,
      },
      {
        way: 'Enter',
        leave: () =>
          fireEvent.keyDown(screen.getByTestId('comment-textarea'), {
            key: 'Enter',
          }),
        closeOnSave: true,
      },
      {
        way: 'leaving the field again',
        leave: (): void => {
          fireEvent.focus(screen.getByTestId('comment-textarea'))
          fireEvent.blur(screen.getByTestId('comment-textarea'))
        },
        closeOnSave: false,
      },
    ])(
      'text whose save got no answer is sent again by $way, and stays until it is stored',
      async ({ leave, closeOnSave }) => {
        // Arrange: no answer in time. The card goes on showing the text
        mockOnSave.mockResolvedValue(false)
        const { rerender } = render(
          <CommentInlineEdit {...defaultProps} initialValue="old text" />,
        )
        const textarea = screen.getByTestId('comment-textarea')
        fireEvent.change(textarea, { target: { value: 'typed here' } })
        fireEvent.blur(textarea)
        rerender(
          <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
        )
        await act(async () => undefined)

        // Act
        leave()
        await act(async () => undefined)
        // The board is fetched: the text was never stored
        rerender(
          <CommentInlineEdit {...defaultProps} initialValue="old text" />,
        )

        // Assert
        expect(mockOnSave.mock.calls).toEqual([
          ['typed here', { closeOnSave: false }],
          ['typed here', { closeOnSave }],
        ])
        expect(textarea).toHaveValue('typed here')
      },
    )

    test('Escape gives up text whose save got no answer: leaving the editor later does not send it', async () => {
      // Arrange
      mockOnSave.mockResolvedValue(false)
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'typed here' } })
      fireEvent.blur(textarea)
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )
      await act(async () => undefined)

      // Act
      fireEvent.keyDown(textarea, { key: 'Escape' })
      fireEvent.focus(textarea)
      fireEvent.blur(textarea)

      // Assert
      expect(mockOnSave).toHaveBeenCalledTimes(1)
    })

    test('an editor is empty when its comment is deleted before its own save was answered', async () => {
      // Arrange
      let answer = (_isStored: boolean): void => undefined
      mockOnSave.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          answer = resolve
        }),
      )
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'typed here' } })
      fireEvent.click(screen.getByTestId('comment-save-btn'))
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )

      // Act: Delete Comment, then the answer to the save before it
      rerender(<CommentInlineEdit {...defaultProps} initialValue="" />)
      await act(async () => answer(true))
      fireEvent.blur(textarea)

      // Assert: leaving the editor does not save the deleted text again
      expect(textarea).toHaveValue('')
      expect(mockOnSave).toHaveBeenCalledTimes(1)
    })

    test('typed text stays in the editor when it is left a second time before its save is refused', async () => {
      // Arrange
      let answer = (_isStored: boolean): void => undefined
      mockOnSave.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          answer = resolve
        }),
      )
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'typed here' } })
      fireEvent.blur(textarea)
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )

      // Act: the field is visited once more, then the server refuses
      fireEvent.focus(textarea)
      fireEvent.blur(textarea)
      rerender(<CommentInlineEdit {...defaultProps} initialValue="old text" />)
      await act(async () => answer(false))

      // Assert
      expect(textarea).toHaveValue('typed here')
      expect(mockOnSave).toHaveBeenCalledTimes(1)
    })

    test('an editor follows the comment again once the text of a refused save was put back by hand', async () => {
      // Arrange
      mockOnSave.mockResolvedValueOnce(false)
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'typed here' } })
      fireEvent.blur(textarea)
      await act(async () => undefined)
      fireEvent.change(textarea, { target: { value: 'old text' } })
      fireEvent.blur(textarea)

      // Act
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="newer text" />,
      )

      // Assert
      expect(textarea).toHaveValue('newer text')
    })

    test('an editor is empty once its comment is deleted, although an earlier save was refused', async () => {
      // Arrange: the comment was empty at first, and only the second save is
      // stored
      mockOnSave.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="" />,
      )
      const textarea = screen.getByTestId('comment-textarea')
      fireEvent.change(textarea, { target: { value: 'first text' } })
      fireEvent.blur(textarea)
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="first text" />,
      )
      fireEvent.change(textarea, { target: { value: 'second text' } })
      fireEvent.blur(textarea)
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="second text" />,
      )
      await act(async () => undefined)

      // Act: Delete Comment
      rerender(<CommentInlineEdit {...defaultProps} initialValue="" />)
      fireEvent.blur(textarea)

      // Assert: leaving the editor does not save the deleted text again
      expect(textarea).toHaveValue('')
      expect(mockOnSave).toHaveBeenCalledTimes(2)
    })

    test('typed text stays in the editor when its save is refused', async () => {
      // Arrange: the card shows the text at once, as it is saved
      mockOnSave.mockResolvedValue(false)
      const { rerender } = render(
        <CommentInlineEdit {...defaultProps} initialValue="old text" />,
      )
      fireEvent.change(screen.getByTestId('comment-textarea'), {
        target: { value: 'typed here' },
      })
      fireEvent.blur(screen.getByTestId('comment-textarea'))
      rerender(
        <CommentInlineEdit {...defaultProps} initialValue="typed here" />,
      )

      // Act: the server refuses, and the card takes its text back
      rerender(<CommentInlineEdit {...defaultProps} initialValue="old text" />)

      await act(async () => undefined)

      // Assert
      expect(screen.getByTestId('comment-textarea')).toHaveValue('typed here')
    })
  })
})
