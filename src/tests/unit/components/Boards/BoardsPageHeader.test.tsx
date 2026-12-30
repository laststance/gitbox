/**
 * Component Tests: the title and the subtitle of `/boards`
 *
 * What a refused save does. That a saved text is there again after a reload is
 * checked in a browser (e2e/logged-in/boards-page-header-inline-edit.spec.ts).
 *
 * @see src/components/Boards/BoardsPageHeader.tsx
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { expect, test, vi } from 'vitest'

import { BoardsPageHeader } from '@/components/Boards/BoardsPageHeader'
import {
  updateBoardsPageSubtitle,
  updateBoardsPageTitle,
} from '@/lib/actions/user-settings'

vi.mock('@/lib/actions/user-settings', () => ({
  updateBoardsPageTitle: vi.fn(),
  updateBoardsPageSubtitle: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

// Value: protects=the texts above the boards show what is stored: a refused one goes back, and the reason is given; fails_when=the new text stays, or nobody is told; why_new=the file moved, and no test held a refusal; seam=the actions are stand-ins; no_claim=the keys of the field
test.each([
  ['title', 'My Boards', updateBoardsPageTitle],
  [
    'subtitle',
    'Manage your GitHub repositories in Kanban format',
    updateBoardsPageSubtitle,
  ],
] as const)(
  'a refused %s goes back to the text that is stored',
  async (name, stored, action) => {
    // Arrange
    vi.mocked(toast.error).mockClear()
    vi.mocked(action).mockResolvedValue({
      success: false,
      error: 'Too many requests. Wait a moment.',
    })
    render(<BoardsPageHeader initialTitle={null} initialSubtitle={null} />)

    // Act
    fireEvent.click(screen.getByTestId(`boards-page-${name}`))
    const field = screen.getByRole('textbox')
    fireEvent.change(field, { target: { value: 'Work' } })
    await act(async () => fireEvent.keyDown(field, { key: 'Enter' }))

    // Assert
    expect(action).toHaveBeenCalledExactlyOnceWith('Work')
    expect(screen.getByTestId(`boards-page-${name}`)).toHaveTextContent(stored)
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      'Too many requests. Wait a moment.',
    )
  },
)
