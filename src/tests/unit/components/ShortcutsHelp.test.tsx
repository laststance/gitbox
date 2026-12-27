/**
 * Component Tests: Keyboard Shortcuts
 *
 * The dialog names a key only on the pages where it works.
 *
 * @see src/components/ShortcutsHelp.tsx
 */

import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { ShortcutsHelp } from '@/components/ShortcutsHelp'

let currentPath = '/inbox'
vi.mock('next/navigation', () => ({ usePathname: () => currentPath }))

test('names / for the search on Repository Inbox', () => {
  // Arrange
  currentPath = '/inbox'

  // Act
  render(<ShortcutsHelp defaultOpen />)

  // Assert
  expect(screen.getByText('Search repositories')).toBeVisible()
  expect(screen.getByText('Go to Boards')).toBeVisible()
})

test.each(['/boards', '/board/board-1', '/'])(
  'does not name / on %s, which has no such field',
  (path) => {
    // Arrange
    currentPath = path

    // Act
    render(<ShortcutsHelp defaultOpen />)

    // Assert
    expect(screen.queryByText('Search repositories')).not.toBeInTheDocument()
  },
)
