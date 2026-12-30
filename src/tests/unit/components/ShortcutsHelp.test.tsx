/**
 * Component Tests: Keyboard Shortcuts
 *
 * The dialog names a key only on the pages where it works.
 *
 * @see src/components/ShortcutsHelp.tsx
 */

import {
  render as renderAlone,
  screen,
  type RenderResult,
} from '@testing-library/react'
import type { ReactElement } from 'react'
import { expect, test, vi } from 'vitest'

import { ShortcutsHelp } from '@/components/ShortcutsHelp'

import { pagesTurnedOff } from '../pages-turned-off'

/** The dialog asks the store which pages are off: none, unless a test says so. */
const render = (ui: ReactElement): RenderResult =>
  renderAlone(ui, { wrapper: pagesTurnedOff() })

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

const VIGIL_KEYS = [
  'Go to the next repository',
  'Go to the previous repository',
  'Open the details of the repository',
  'Show or hide the quiet repositories',
]

// Value: protects=the keys of Vigil are named on that page and nowhere else, and Enter once; fails_when=a key is named where nothing listens for it; why_new=new keys; seam=the path is mocked; no_claim=that they work, see vigil.spec.ts
test('names J, K, Enter and E of Vigil on that page only', () => {
  // Arrange
  currentPath = '/vigil'

  // Act
  const { unmount } = render(<ShortcutsHelp defaultOpen />)

  // Assert
  for (const text of VIGIL_KEYS) expect(screen.getByText(text)).toBeVisible()
  expect(screen.queryByText('Open card')).not.toBeInTheDocument()
  expect(screen.getByText('Go to Boards')).toBeVisible()

  // Act & Assert
  unmount()
  currentPath = '/inbox'
  render(<ShortcutsHelp defaultOpen />)
  for (const text of VIGIL_KEYS) {
    expect(screen.queryByText(text)).not.toBeInTheDocument()
  }
  expect(screen.getByText('Open card')).toBeVisible()
})

// Value: protects=no key is named that does nothing: a page that is off has no list and no search; fails_when=the path alone decides; why_new=pages can be turned off; seam=the path and the store are filled by hand; no_claim=none beyond protects
test('names no key of a page that is turned off, and those that lead away from it', () => {
  // Arrange
  currentPath = '/vigil'

  // Act
  const { unmount } = renderAlone(<ShortcutsHelp defaultOpen />, {
    wrapper: pagesTurnedOff('vigil'),
  })

  // Assert
  for (const text of [...VIGIL_KEYS, 'Open card']) {
    expect(screen.queryByText(text)).not.toBeInTheDocument()
  }
  expect(screen.getByText('Go to Boards')).toBeVisible()

  // Act & Assert
  unmount()
  currentPath = '/focus'
  renderAlone(<ShortcutsHelp defaultOpen />, {
    wrapper: pagesTurnedOff('focus'),
  })
  expect(screen.queryByText('Search repositories')).not.toBeInTheDocument()
})
