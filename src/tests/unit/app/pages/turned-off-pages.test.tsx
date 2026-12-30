/**
 * Unit Tests: a page the user has turned off
 *
 * Its address says so. It loads nothing: GitHub and the database are not asked
 * for a page nobody wants to see.
 *
 * @see src/components/PageSwitches/PageTurnedOff.tsx
 * @see src/lib/page-switches/load-page-switches.ts
 */

import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { expect, test, vi } from 'vitest'

import FavoritesPage from '@/app/boards/favorites/page'
import { loadBoardSummaries } from '@/app/boards/load-board-summaries'
import CockpitPage from '@/app/cockpit/page'
import FocusPage from '@/app/focus/page'
import InboxPage from '@/app/inbox/page'
import VigilRoute from '@/app/vigil/page'
import { getUserPresets } from '@/lib/actions/user-presets'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import { isPageOff } from '@/lib/page-switches/load-page-switches'
import { loadPortfolio } from '@/lib/portfolio/load-portfolio'
import { loadVigil } from '@/lib/portfolio/load-vigil'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/auth/require-claims', () => ({
  requireClaims: vi.fn(async () => ({
    supabase: { from },
    claims: { sub: 'user-1' },
  })),
}))
vi.mock('@/lib/page-switches/load-page-switches', () => ({
  isPageOff: vi.fn(async () => true),
}))
vi.mock('@/lib/portfolio/load-portfolio', () => ({ loadPortfolio: vi.fn() }))
vi.mock('@/lib/portfolio/load-vigil', () => ({ loadVigil: vi.fn() }))
vi.mock('@/lib/actions/user-presets', () => ({ getUserPresets: vi.fn() }))
vi.mock('@/app/boards/load-board-summaries', () => ({
  loadBoardSummaries: vi.fn(),
}))

interface TurnedOffPage {
  pageId: SidebarPageId
  Page: () => Promise<ReactElement>
  title: string
  sentence: string
}

// Value: protects=a page that is off is off by its address too, asks nobody for data and leads to its switch; fails_when=the check is left out, asks for another page or comes after the load; why_new=new check in five pages; seam=the loaders and the switch are stand-ins; no_claim=the time saved
test.each<TurnedOffPage>([
  {
    pageId: 'inbox',
    Page: InboxPage,
    title: 'Repository Inbox',
    sentence: 'Repository Inbox is turned off. What you saved is kept.',
  },
  {
    pageId: 'focus',
    Page: FocusPage,
    title: 'Focus Board',
    sentence: 'Focus Board is turned off. What you saved is kept.',
  },
  {
    pageId: 'cockpit',
    Page: CockpitPage,
    title: 'Project Cockpit',
    sentence: 'Project Cockpit is turned off. What you saved is kept.',
  },
  {
    pageId: 'vigil',
    Page: VigilRoute,
    title: 'Vigil',
    sentence: 'Vigil is turned off. What you saved is kept.',
  },
  {
    pageId: 'favorites',
    Page: FavoritesPage,
    title: 'Favorite Boards',
    sentence: 'Favorites is turned off. What you saved is kept.',
  },
])('$title says that it is off and loads nothing', async (page) => {
  // Arrange
  vi.clearAllMocks()

  // Act
  render(await page.Page())

  // Assert
  expect(isPageOff).toHaveBeenCalledExactlyOnceWith(page.pageId)
  expect(
    screen.getByRole('heading', { level: 1, name: page.title }),
  ).toBeVisible()
  expect(screen.getByText(page.sentence)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute(
    'href',
    '/settings',
  )
  for (const load of [
    loadPortfolio,
    loadVigil,
    getUserPresets,
    loadBoardSummaries,
    from,
  ]) {
    expect(load).not.toHaveBeenCalled()
  }
})
