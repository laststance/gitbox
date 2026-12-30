'use client'

import { createContext, useContext } from 'react'

import type {
  toggleBoardFavorite,
  updateBoardPositions,
} from '@/lib/actions/board'
import type { saveRepositoryPortfolio } from '@/lib/actions/repository-portfolio'

/**
 * What a page calls in place of its Server Actions while an onboarding shows
 * it with mock data. Each answers at once, and nothing reaches the server.
 */
export interface MockPageActions {
  saveRepositoryPortfolio: typeof saveRepositoryPortfolio
  toggleBoardFavorite: typeof toggleBoardFavorite
  updateBoardPositions: typeof updateBoardPositions
}

/** `null` around every page that shows the data of the user. */
export const MockPageContext = createContext<MockPageActions | null>(null)

/**
 * Tells whether the page shows mock data, and what it calls then.
 *
 * Called by the parts of the five pages that send something ({@link usePortfolio},
 * {@link BoardCard}, {@link BoardGrid}), write the address
 * ({@link useAddressParams}) or have a link Next.js would load ahead.
 *
 * @returns The stand-ins, `null` on the page of the user.
 * @example
 * const mockPage = useMockPage()
 * const toggle = mockPage?.toggleBoardFavorite ?? toggleBoardFavorite
 */
export function useMockPage(): MockPageActions | null {
  return useContext(MockPageContext)
}
