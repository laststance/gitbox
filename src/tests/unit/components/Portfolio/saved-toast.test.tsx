/**
 * Unit Tests: the message of a stage that was saved, on the real toast library
 *
 * The other tests of the portfolio pages replace Sonner and look at what it
 * was told. Sonner closes a toast in two steps after its button was pressed:
 * it plays the exit, and takes the toast with that id off the page 200ms
 * later. A message that came in between with the same id left with it, so
 * "Undo" was answered and said nothing (issue #393). Only the library itself
 * shows that.
 *
 * @see src/components/Portfolio/usePortfolio.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { memo } from 'react'
import { Provider } from 'react-redux'
import { Toaster } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { usePortfolio } from '@/components/Portfolio/usePortfolio'
import type {
  DefaultBranchById,
  OpenWorkById,
  Portfolio,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioChange } from '@/lib/portfolio/model'
import portfolioReducer from '@/lib/redux/slices/portfolioSlice'
import { buildRepository } from '@/tests/unit/portfolio-repository'

const LOADED_AT = 1_798_380_000_000

/** The server answers every save at once. */
vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio: async (_ids: number[], change: PortfolioChange) => ({
    success: true,
    data: { change, savedAt: 1_798_380_005_000 },
  }),
}))
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

const PORTFOLIO: Portfolio = {
  repositories: [
    buildRepository({ id: 1, name: 'nsx', stage: 'Polish' }),
    buildRepository({ id: 2, name: 'gitbox', stage: 'Polish' }),
  ],
  openWorkById: new Promise<OpenWorkById>(() => undefined),
  defaultBranchById: new Promise<DefaultBranchById>(() => undefined),
  loadedAt: LOADED_AT,
}

/** One button for each repository that ships it. */
const ShipButtons = memo(function ShipButtons() {
  const { repositories, saveChange } = usePortfolio(PORTFOLIO)
  return repositories.map((repository) => (
    <button
      key={repository.id}
      type="button"
      onClick={() => void saveChange([repository], { stage: 'Done' })}
    >
      Ship {repository.fullName}
    </button>
  ))
})

/** Lets this much time pass, with all it brings about. */
const pass = async (milliseconds: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })

/** The toasts that are on the page, by their first line. */
const readToasts = (): (string | null | undefined)[] =>
  [...document.querySelectorAll('[data-sonner-toast]')].map(
    (toast) => toast.querySelector('[data-title]')?.textContent,
  )

describe('the message of a saved stage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    render(
      <Provider
        store={configureStore({ reducer: { portfolio: portfolioReducer } })}
      >
        <ShipButtons />
        <Toaster />
      </Provider>,
    )
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // Value: protects="Undo" says what it did; fails_when=its message has the id of the toast that is leaving; why_new=the tests that press "Undo" replace Sonner; seam=the server answers at once; no_claim=how the toast looks
  test('after "Undo" says where the repository went, also when the answer comes at once', async () => {
    // Arrange
    fireEvent.click(screen.getByRole('button', { name: 'Ship laststance/nsx' }))
    await pass(100)
    expect(readToasts()).toEqual(['laststance/nsx moved to Done'])

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await pass(1_500)

    // Assert: the first one is gone, the second stays
    expect(readToasts()).toEqual(['laststance/nsx moved to Polish'])
    await pass(6_000)
    expect(readToasts()).toEqual(['laststance/nsx moved to Polish'])
    await pass(1_000)
    expect(readToasts()).toEqual([])
  })

  // Value: protects=who sorts many repositories sees one message, the last; fails_when=every save gets a toast of its own; why_new=as above; seam=the server answers at once; no_claim=none
  test('replaces the one before when two repositories are moved in a row', async () => {
    // Arrange
    fireEvent.click(screen.getByRole('button', { name: 'Ship laststance/nsx' }))
    await pass(1_000)

    // Act
    fireEvent.click(
      screen.getByRole('button', { name: 'Ship laststance/gitbox' }),
    )
    await pass(100)

    // Assert
    expect(readToasts()).toEqual(['laststance/gitbox moved to Done'])
  })

  // Value: protects=a stage saved right when the message before it runs out is still told; fails_when=only a pressed button gives the next save a toast of its own; why_new=the same loss without a press; seam=the server answers at once; no_claim=none
  test('is there when the one before runs out at the same moment', async () => {
    // Arrange: 8 seconds are the time of a message with "Undo"
    fireEvent.click(screen.getByRole('button', { name: 'Ship laststance/nsx' }))
    await pass(8_050)

    // Act
    fireEvent.click(
      screen.getByRole('button', { name: 'Ship laststance/gitbox' }),
    )
    await pass(1_500)

    // Assert
    expect(readToasts()).toEqual(['laststance/gitbox moved to Done'])
  })
})
