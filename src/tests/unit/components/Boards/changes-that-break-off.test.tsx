/**
 * Component Tests: the changes of a board whose request breaks off
 *
 * What a transition or `useActionState` throws goes to `error.tsx`, and the
 * page is gone. Here such a throw would fail the test. The order of the boards
 * is in `BoardGrid.reorder.test.tsx`.
 *
 * @see src/lib/utils/report-broken-save.ts
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { BoardCard } from '@/components/Boards/BoardCard'
import { BoardSettingsDialog } from '@/components/Boards/BoardSettingsDialog'
import { BoardsPageHeader } from '@/components/Boards/BoardsPageHeader'
import { DeleteBoardDialog } from '@/components/Boards/DeleteBoardDialog'
import { RenameBoardDialog } from '@/components/Boards/RenameBoardDialog'
import { CreateLinkTypeDialog } from '@/components/Modals/CreateLinkTypeDialog'
import {
  deleteBoardAction,
  renameBoardAction,
  toggleBoardFavorite,
  toggleBoardSubtitleVisibility,
  updateBoardSettingsAction,
  updateBoardSubtitle,
} from '@/lib/actions/board'
import { createUserPreset } from '@/lib/actions/user-presets'
import { updateBoardsPageTitle } from '@/lib/actions/user-settings'

vi.mock('@/lib/actions/board', () => ({
  deleteBoardAction: vi.fn(),
  renameBoardAction: vi.fn(),
  toggleBoardFavorite: vi.fn(),
  toggleBoardSubtitleVisibility: vi.fn(),
  updateBoardSettingsAction: vi.fn(),
  updateBoardSubtitle: vi.fn(),
}))
vi.mock('@/lib/actions/user-settings', () => ({
  updateBoardsPageSubtitle: vi.fn(),
  updateBoardsPageTitle: vi.fn(),
}))
vi.mock('@/lib/actions/user-presets', () => ({ createUserPreset: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  unstable_isUnrecognizedActionError: () => false,
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const BROKEN_OFF = new TypeError('Failed to fetch')

/** The message for a request that broke off, once, with its way on. */
function expectToldOnce(title: string): void {
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    title,
    expect.objectContaining({
      description:
        'The connection broke off. Reload the page to see what was saved.',
      action: { label: 'Reload page', onClick: expect.any(Function) },
    }),
  )
}

/** Presses a button and waits for what the press leads to. */
async function press(name: string): Promise<void> {
  await act(async () => fireEvent.click(screen.getByRole('button', { name })))
}

function renderSettings(): { onClose: ReturnType<typeof vi.fn> } {
  const onClose = vi.fn()
  render(
    <BoardSettingsDialog
      isOpen
      onClose={onClose}
      boardId="board-1"
      boardName="Work"
      onRenameSuccess={vi.fn()}
      onDeleteSuccess={vi.fn()}
    />,
  )
  return { onClose }
}

beforeEach(() => {
  vi.clearAllMocks()
})

// Value: protects=a lost connection costs the star and not the list of boards; fails_when=what the action throws reaches the page, or the star stays filled; why_new=seen on 2026-12-31 (issue #490); seam=the action is a stand-in; no_claim=a star that was stored and whose answer was lost
test('the star of a board goes back', async () => {
  // Arrange
  vi.mocked(toggleBoardFavorite).mockRejectedValue(BROKEN_OFF)
  const onToggleFavorite = vi.fn()
  render(
    <BoardCard
      board={{
        id: 'board-1',
        name: 'Work',
        subtitle: null,
        user_id: 'user-1',
        is_favorite: false,
        settings: null,
        position: 0,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      }}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleFavorite={onToggleFavorite}
    />,
  )

  // Act
  await press('Add Work to favorites')

  // Assert
  expect(
    screen.getByRole('button', { name: 'Add Work to favorites' }),
  ).toBeEnabled()
  expect(onToggleFavorite).toHaveBeenLastCalledWith('board-1', false)
  expectToldOnce('Failed to update favorite')
})

// Value: protects=the star shows what is stored: the first press was saved and only its answer was lost, so the second one took the favorite away; fails_when=the star follows the press and not the answer; why_new=found by the review of issue #490; seam=as above; no_claim=none beyond protects
test('the star follows the answer of the server on a second press', async () => {
  // Arrange
  vi.mocked(toggleBoardFavorite)
    .mockRejectedValueOnce(BROKEN_OFF)
    .mockResolvedValueOnce({ success: true, isFavorite: false })
  const onToggleFavorite = vi.fn()
  render(
    <BoardCard
      board={{
        id: 'board-1',
        name: 'Work',
        subtitle: null,
        user_id: 'user-1',
        is_favorite: false,
        settings: null,
        position: 0,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      }}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleFavorite={onToggleFavorite}
    />,
  )
  await press('Add Work to favorites')

  // Act
  await press('Add Work to favorites')

  // Assert
  expect(
    screen.getByRole('button', { name: 'Add Work to favorites' }),
  ).toBeVisible()
  expect(onToggleFavorite).toHaveBeenLastCalledWith('board-1', false)
  expect(toast.success).toHaveBeenCalledExactlyOnceWith(
    'Removed from favorites',
    { description: '"Work" has been removed from favorites.' },
  )
})

// Value: protects=the typed name is not lost with the connection, and can be sent again; fails_when=the dialog or its text is gone, or a second press sends nothing; why_new=as above; seam=as above; no_claim=as above
test('Rename Board stays open with the typed name, and sends it again', async () => {
  // Arrange
  vi.mocked(renameBoardAction)
    .mockRejectedValueOnce(BROKEN_OFF)
    .mockResolvedValueOnce({ success: true, newName: 'Home' })
  const onRenameSuccess = vi.fn()
  const onClose = vi.fn()
  render(
    <RenameBoardDialog
      isOpen
      onClose={onClose}
      onRenameSuccess={onRenameSuccess}
      boardId="board-1"
      currentName="Work"
    />,
  )
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Home' } })

  // Act
  await press('Rename board to Home')

  // Assert
  expect(screen.getByRole('textbox')).toHaveValue('Home')
  expect(onRenameSuccess).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
  expectToldOnce('Failed to rename board')

  // Act and assert
  await press('Rename board to Home')
  expect(onRenameSuccess).toHaveBeenCalledExactlyOnceWith('Home')
  expect(onClose).toHaveBeenCalledTimes(1)
})

// Value: protects=a board is not shown as deleted when nobody knows it; fails_when=the board leaves the list, or the page is gone; why_new=as above; seam=as above; no_claim=as above
test('Delete Board stays open, and the board stays in the list', async () => {
  // Arrange
  vi.mocked(deleteBoardAction).mockRejectedValue(BROKEN_OFF)
  const onDeleteSuccess = vi.fn()
  const onClose = vi.fn()
  render(
    <DeleteBoardDialog
      isOpen
      onClose={onClose}
      onDeleteSuccess={onDeleteSuccess}
      boardId="board-1"
      boardName="Work"
    />,
  )

  // Act
  await press('Delete board Work')

  // Assert
  expect(screen.getByRole('alertdialog')).toBeVisible()
  expect(onDeleteSuccess).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
  expectToldOnce('Failed to delete board')
})

// Value: protects=the settings of a board keep the board on the page and the choices in the dialog; fails_when=one of the five changes of the dialog throws, closes it or says nothing; why_new=as above; seam=as above; no_claim=as above
test('Board Settings stays open after each of its changes', async () => {
  // Arrange
  for (const action of [
    renameBoardAction,
    updateBoardSettingsAction,
    deleteBoardAction,
    updateBoardSubtitle,
    toggleBoardSubtitleVisibility,
  ]) {
    vi.mocked(action).mockRejectedValue(BROKEN_OFF)
  }
  const { onClose } = renderSettings()
  const dialog = screen.getByRole('dialog', { name: 'Board Settings' })

  // Act and assert: General
  fireEvent.change(screen.getByDisplayValue('Work'), {
    target: { value: 'Home' },
  })
  await press('Rename board to Home')
  expectToldOnce('Failed to rename board')
  expect(screen.getByDisplayValue('Home')).toBeVisible()

  vi.mocked(toast.error).mockClear()
  await press('Save Subtitle')
  expectToldOnce('Failed to update subtitle')

  vi.mocked(toast.error).mockClear()
  const theSwitch = screen.getByRole('switch')
  await act(async () => fireEvent.click(theSwitch))
  expectToldOnce('Failed to update visibility')
  expect(theSwitch).toBeChecked()

  // Act and assert: Cards
  vi.mocked(toast.error).mockClear()
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Cards' }))
  fireEvent.click(screen.getByRole('button', { name: 'Large' }))
  await press('Save Settings')
  expectToldOnce('Failed to update settings')
  expect(screen.getByRole('button', { name: 'Large' })).toHaveClass(
    'border-primary',
  )

  // Act and assert: Danger Zone
  vi.mocked(toast.error).mockClear()
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Danger Zone' }))
  await press('Delete Board')
  await press('Delete board Work')
  expectToldOnce('Failed to delete board')
  expect(screen.getByRole('alertdialog')).toBeVisible()

  expect(dialog).toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
})

// Value: protects=a title that goes back says why; fails_when=the old text comes back without a word, as it did; why_new=as above, BoardsPageHeader.test.tsx has the refusal; seam=as above; no_claim=the title of a board, which waits in the same function
test('a title that was edited in place goes back and says so', async () => {
  // Arrange
  vi.mocked(updateBoardsPageTitle).mockRejectedValue(BROKEN_OFF)
  render(<BoardsPageHeader initialTitle={null} initialSubtitle={null} />)
  fireEvent.click(screen.getByTestId('boards-page-title'))
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value: 'Mine' } })

  // Act
  await act(async () => fireEvent.keyDown(field, { key: 'Enter' }))

  // Assert
  expect(screen.getByTestId('boards-page-title')).toHaveTextContent('My Boards')
  expectToldOnce('Failed to save the change')
})

// Value: protects=the note a link type is made for stays open; fails_when=the throw takes the board away, and the note with it; why_new=as above; seam=as above; no_claim=the note itself, whose draft is stored in the browser
test('Create Custom Link Type stays open with the typed name', async () => {
  // Arrange
  vi.mocked(createUserPreset).mockRejectedValue(BROKEN_OFF)
  const onOpenChange = vi.fn()
  render(<CreateLinkTypeDialog open onOpenChange={onOpenChange} />)
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Status page' },
  })

  // Act
  await act(async () =>
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!),
  )

  // Assert
  expect(screen.getByLabelText('Name')).toHaveValue('Status page')
  expect(onOpenChange).not.toHaveBeenCalled()
  expectToldOnce('Failed to create the link type')
})
