/**
 * Component Tests: the links of the note dialog
 *
 * Each key that is typed into the address of a row goes to the list, so Save of
 * the dialog has it however the user leaves the row (#432).
 *
 * @see src/components/Modals/LinkManager.tsx
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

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

describe('leaving a row', () => {
  const addressField = (): HTMLElement =>
    screen.getByRole('textbox', { name: 'vercel URL' })

  /** Adds a row and types an address into it. */
  async function typeIntoNewRow(address: string): Promise<void> {
    await userEvent.click(screen.getByRole('button', { name: 'Add URL' }))
    await userEvent.type(addressField(), address)
  }

  test('Tab over Save URL and Delete stores the address, and the focus goes on to the next control', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([])
    await typeIntoNewRow('https://gitbox.example')

    // Act
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Save URL' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Delete vercel' })).toHaveFocus()
    expect(addressField()).toBeVisible()
    await userEvent.tab()

    // Assert
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'https://gitbox.example' },
    ])
    expect(
      screen.getByRole('link', { name: /^https:\/\/gitbox\.example/ }),
    ).toBeVisible()
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(
      screen.getByRole('button', { name: 'Edit vercel URL' }),
    ).not.toHaveFocus()
  })

  test('Shift+Tab over the type menu stores the address too', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([])
    await typeIntoNewRow('https://gitbox.example')

    // Act
    await userEvent.tab({ shift: true })
    expect(
      screen.getByRole('combobox', { name: 'Select link type' }),
    ).toHaveFocus()
    await userEvent.tab({ shift: true })

    // Assert
    expect(screen.getByRole('button', { name: 'Add URL' })).toHaveFocus()
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'https://gitbox.example' },
    ])
  })

  test('the message goes as soon as the address is right, and "Add URL" keeps the address', async () => {
    // Arrange: the error appears 300 ms after the last key
    const { onLinksChange } = renderLinks([])
    await typeIntoNewRow('gitbox.example')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'URL must start with http:// or https://',
    )
    await userEvent.clear(addressField())
    await userEvent.type(addressField(), 'https://gitbox.example')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Add URL' }))

    // Assert
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'https://gitbox.example' },
      { type: 'vercel', url: '' },
    ])
  })

  test('an address that is not valid stays in its field with the reason, also when another row is edited', async () => {
    // Arrange
    renderLinks([{ type: 'docs', url: 'https://docs.example' }])
    await typeIntoNewRow('gitbox.example')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Edit docs URL' }))

    // Assert
    expect(screen.getByRole('textbox', { name: 'docs URL' })).toHaveFocus()
    expect(addressField()).toHaveValue('gitbox.example')
    await screen.findByRole('alert')
    expect(addressField()).toHaveAccessibleDescription(
      'URL must start with http:// or https://',
    )
  })

  test('Delete throws the typed address away, by keyboard and by mouse', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([])
    await typeIntoNewRow('https://gitbox.example')

    // Act 1
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')

    // Assert 1
    expect(onLinksChange).toHaveBeenLastCalledWith([])

    // Act 2
    await typeIntoNewRow('https://gitbox.example')
    await userEvent.click(screen.getByRole('button', { name: 'Delete vercel' }))

    // Assert 2
    expect(onLinksChange).toHaveBeenLastCalledWith([])
  })

  test('Delete by keyboard gives the focus to the next link, and to "Add URL" after the last one', async () => {
    // Arrange
    renderLinks([
      { type: 'vercel', url: 'https://gitbox.example' },
      { type: 'docs', url: 'https://docs.example' },
    ])
    screen.getByRole('button', { name: 'Delete vercel' }).focus()

    // Act, Assert
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Delete docs' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Add URL' })).toHaveFocus()
  })

  test('Escape throws the typed address away and leaves the saved one', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([
      { type: 'vercel', url: 'https://gitbox.example' },
    ])
    await userEvent.click(
      screen.getByRole('button', { name: 'Edit vercel URL' }),
    )
    await userEvent.type(addressField(), '/other')

    // Act
    await userEvent.keyboard('{Escape}')

    // Assert
    expect(
      screen.getByRole('link', { name: /^https:\/\/gitbox\.example \(/ }),
    ).toBeVisible()
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'https://gitbox.example' },
    ])
  })

  test('the list has the address while the focus is still in the field, also one that is not valid', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([])

    // Act
    await typeIntoNewRow('gitbox.example')

    // Assert
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'gitbox.example' },
    ])
  })

  test('an address that is not valid is in its field when the list opens, as from a draft', () => {
    // Act
    renderLinks([{ type: 'vercel', url: 'javascript:alert(1)' }])

    // Assert
    expect(addressField()).toHaveValue('javascript:alert(1)')
    expect(addressField()).toHaveAccessibleDescription(
      'URL must start with http:// or https://',
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    // The user has not come to it yet
    expect(addressField()).not.toHaveFocus()
  })

  test('Escape leaves a wrong address of a draft in its field, and does not empty the link', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([
      { type: 'vercel', url: 'gitbox.example' },
    ])
    await userEvent.type(addressField(), '/other')

    // Act
    await userEvent.keyboard('{Escape}')

    // Assert
    expect(addressField()).toHaveValue('gitbox.example')
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'gitbox.example' },
    ])
  })

  test('Escape that cancels a conversion of Japanese input leaves the typed address', async () => {
    // Arrange
    renderLinks([{ type: 'vercel', url: 'https://gitbox.example' }])
    await userEvent.click(
      screen.getByRole('button', { name: 'Edit vercel URL' }),
    )
    await userEvent.type(addressField(), '/other')

    // Act
    fireEvent.keyDown(addressField(), { key: 'Escape', isComposing: true })

    // Assert
    expect(addressField()).toHaveValue('https://gitbox.example/other')
  })

  test('an address that is pasted with a space of a formatted text is right', async () => {
    // Arrange
    const { onLinksChange } = renderLinks([])
    await userEvent.click(screen.getByRole('button', { name: 'Add URL' }))

    // Act
    await userEvent.paste('\u00a0https://gitbox.example\u00a0')

    // Assert
    expect(onLinksChange).toHaveBeenLastCalledWith([
      { type: 'vercel', url: 'https://gitbox.example' },
    ])
  })

  test('the address stays in its field when the browser window loses the focus', async () => {
    // Arrange
    renderLinks([])
    await typeIntoNewRow('https://gitbox')

    // Act: the field stays the active element then
    fireEvent.blur(addressField(), { relatedTarget: null })

    // Assert
    expect(addressField()).toHaveValue('https://gitbox')
  })
})
