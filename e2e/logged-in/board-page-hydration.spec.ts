/**
 * Board page hydration E2E Test
 *
 * The board's columns and cards used to be kept in localStorage. On the
 * next visit the store held them while React hydrated the page, the server
 * had rendered the page without columns, and React threw the server's markup
 * away with error #418 ("Hydration failed"). They are not stored any more,
 * and a copy that an earlier version left behind is not read back.
 */

import { test, expect } from '../fixtures/coverage'
import { BOARD_IDS, CARD_IDS, STATUS_IDS } from '../helpers/db-query'
import { expectServerDocumentHolds } from '../helpers/server-document'
import { removeV1PlanOfCard5, saveV1PlanOfCard5 } from '../helpers/v1-plan'

test.describe('Board page hydration', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  test('the server document of a board is the board', async ({ page }) => {
    await expectServerDocumentHolds(
      page,
      `/board/${BOARD_IDS.testBoard}`,
      'Pending',
    )
  })

  test('a board opens without a React hydration error in a browser that still holds a board of an earlier version', async ({
    page,
  }) => {
    // Arrange: the state an earlier version stored, with one column of the board
    await page.addInitScript(
      ({ boardId, statusId }) => {
        if (sessionStorage.getItem('gitbox-e2e-old-board-seeded')) return
        sessionStorage.setItem('gitbox-e2e-old-board-seeded', 'true')
        localStorage.setItem(
          'gitbox-state',
          JSON.stringify({
            version: 0,
            state: {
              settings: {
                theme: 'system',
                compactMode: false,
                showCardMetadata: true,
                organizationFilter: 'all',
                sidebarCollapsed: false,
              },
              board: {
                statusLists: [
                  {
                    id: statusId,
                    title: 'Stored by an earlier version',
                    color: '#6B7280',
                    gridRow: 0,
                    gridCol: 0,
                    boardId,
                    createdAt: '2026-01-01T00:00:00.000Z',
                    updatedAt: '2026-01-01T00:00:00.000Z',
                  },
                ],
                repoCards: [],
              },
              draft: { notes: {} },
            },
          }),
        )
      },
      { boardId: BOARD_IDS.testBoard, statusId: STATUS_IDS.pending },
    )
    const pageErrors: string[] = []
    const hydrationErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => {
      const text = message.text()
      if (
        text.includes('Hydration') ||
        text.includes('hydration') ||
        text.includes('mismatch') ||
        text.includes('did not match') ||
        text.includes('server-rendered HTML')
      ) {
        hydrationErrors.push(text)
      }
    })

    // Act
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await expect(page.locator('[data-status-column-id]').first()).toBeVisible()
    await page.waitForLoadState('networkidle')

    // Assert: the server's markup was kept, and the stored column is nowhere
    expect(pageErrors).toEqual([])
    expect(hydrationErrors).toEqual([])
    await expect(page.getByText('Stored by an earlier version')).toHaveCount(0)
  })

  test('the columns and cards of a board are not written to localStorage', async ({
    page,
  }) => {
    // Arrange
    await page.addInitScript(() => {
      if (sessionStorage.getItem('gitbox-e2e-storage-cleared')) return
      localStorage.removeItem('gitbox-state')
      sessionStorage.setItem('gitbox-e2e-storage-cleared', 'true')
    })
    await page.goto(`/board/${BOARD_IDS.testBoard}`)
    await expect(page.locator('[data-status-column-id]').first()).toBeVisible()

    // Act: a change the app stores (the sidebar state)
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()

    // Assert
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const stored = localStorage.getItem('gitbox-state')
          return stored === null
            ? null
            : Object.keys(JSON.parse(stored).state).sort()
        }),
      )
      .toEqual(['draft', 'settings'])
  })
})

test.describe('Board page hydration in a time zone behind the server', () => {
  // 03:00 UTC on December 28 is still December 27 here
  test.use({
    storageState: 'e2e/.auth/user.json',
    timezoneId: 'America/Los_Angeles',
  })

  test.afterEach(removeV1PlanOfCard5)

  test('a repository marked v1 done opens without a hydration error and shows the day where the user is', async ({
    page,
  }) => {
    // Arrange
    await saveV1PlanOfCard5({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'pnpm test passes', done: true }],
      v1_release_url:
        'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
      v1_approved_at: '2026-12-26T09:00:00Z',
      v1_done_at: '2026-12-28T03:00:00Z',
    })
    await expectServerDocumentHolds(
      page,
      `/board/${BOARD_IDS.testBoard}`,
      'Dec 28, 2026',
    )
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (/hydrat|did not match|server-rendered HTML/i.test(message.text())) {
        errors.push(message.text())
      }
    })

    // Act
    await page.goto(`/board/${BOARD_IDS.testBoard}`)

    // Assert
    const block = page
      .getByTestId(`repo-card-${CARD_IDS.card5}`)
      .getByTestId('v1-block')
    await expect(block).toContainText('v1 done · Dec 27, 2026')
    await expect(block.getByRole('link', { name: 'Release' })).toBeVisible()
    expect(errors).toEqual([])
  })
})
