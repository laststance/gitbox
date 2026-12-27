/**
 * Component Tests: the links of the note dialog
 *
 * The address that is typed into a row is held by the row until it is saved
 * with Enter or the check button. A row that React builds anew loses it (#387).
 *
 * @see src/components/Modals/LinkManager.tsx
 */

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { LinkManager } from '@/components/Modals/LinkManager'
import type { ProjectLink } from '@/components/ui/editable-url-item'

vi.mock('@/lib/actions/user-presets', () => ({
  getUserPresets: vi.fn(async () => ({ success: true, data: [] })),
  createUserPreset: vi.fn(),
}))

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

/** The dialog's part: it holds the links. Tells each change to the test. */
function renderLinks(initialLinks: ProjectLink[]) {
  const onLinksChange = vi.fn()
  const Links = memo(function Links() {
    const [links, setLinks] = useState(initialLinks)
    return (
      <LinkManager
        links={links}
        onLinksChange={(nextLinks) => {
          onLinksChange(nextLinks)
          setLinks(nextLinks)
        }}
      />
    )
  })
  const { unmount } = render(<Links />)
  return { onLinksChange, unmount }
}

/** Picks a type in the menu of a row. */
async function pickType(rowIndex: number, label: string): Promise<void> {
  const triggers = screen.getAllByRole('combobox', { name: 'Select link type' })
  await userEvent.click(triggers[rowIndex]!)
  await userEvent.click(await screen.findByRole('option', { name: label }))
}

beforeEach(() => {
  toast.mockClear()
  // cmdk scrolls to the marked option; this environment has no layout
  Element.prototype.scrollIntoView = vi.fn()
})

test('an address that is being typed is still there after the type was changed, and Enter saves both', async () => {
  // Arrange
  const { onLinksChange } = renderLinks([])
  await userEvent.click(screen.getByRole('button', { name: 'Add URL' }))
  await userEvent.type(
    screen.getByRole('textbox', { name: 'vercel URL' }),
    'https://sentry.io/organizations/laststance',
  )

  // Act
  await pickType(0, 'Sentry')

  // Assert
  const field = screen.getByRole('textbox', { name: 'sentry URL' })
  expect(field).toHaveValue('https://sentry.io/organizations/laststance')
  await waitFor(() => expect(field).toHaveFocus())

  await userEvent.keyboard('{Enter}')
  expect(onLinksChange).toHaveBeenLastCalledWith([
    { type: 'sentry', url: 'https://sentry.io/organizations/laststance' },
  ])
})

test('an address that is only half typed is still there after the link above it was deleted', async () => {
  // Arrange: half an address is not saved when the field loses the focus
  renderLinks([{ type: 'vercel', url: 'https://gitbox.example' }])
  await userEvent.click(screen.getByRole('button', { name: 'Add URL' }))
  await userEvent.type(
    screen.getByRole('textbox', { name: 'vercel URL' }),
    'docs.exam',
  )

  // Act
  await userEvent.click(
    screen.getAllByRole('button', { name: 'Delete vercel' })[0]!,
  )

  // Assert
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.getByRole('textbox', { name: 'vercel URL' })).toHaveValue(
    'docs.exam',
  )
})

test('"Undo" puts a deleted link back, and the address that is typed below it stays', async () => {
  // Arrange
  renderLinks([
    { type: 'vercel', url: 'https://gitbox.example' },
    { type: 'docs', url: 'https://docs.example' },
  ])
  await userEvent.click(screen.getByRole('button', { name: 'Delete vercel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Edit docs URL' }))
  await userEvent.type(
    screen.getByRole('textbox', { name: 'docs URL' }),
    '/guide',
  )
  const { action } = toast.mock.calls[0]?.[1] as {
    action: { onClick: () => void }
  }

  // Act
  act(() => action.onClick())

  // Assert
  expect(
    screen.getByRole('link', { name: /^https:\/\/gitbox\.example/ }),
  ).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'docs URL' })).toHaveValue(
    'https://docs.example/guide',
  )
})

test('"Undo" goes with the dialog, which holds the list the link would go back to', async () => {
  // Arrange
  const { unmount } = renderLinks([
    { type: 'vercel', url: 'https://gitbox.example' },
  ])
  await userEvent.click(screen.getByRole('button', { name: 'Delete vercel' }))
  expect(toast).toHaveBeenCalledWith(
    'Link deleted',
    expect.objectContaining({ id: 'link-deleted' }),
  )
  toast.dismiss.mockClear()

  // Act
  unmount()

  // Assert
  expect(toast.dismiss).toHaveBeenCalledWith('link-deleted')
})
