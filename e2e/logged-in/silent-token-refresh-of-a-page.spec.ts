/**
 * Silent GitHub Token Refresh of a Page E2E Tests
 *
 * GitHub revokes a token long before its cookie ends, for example after
 * sign-ins on other browsers. The user is still signed in to GitBox then, so
 * the four pages that read GitHub get a new token by themselves and lead back.
 * Only when that has just failed do they ask the user to sign in.
 *
 * The sign-in itself goes to GitHub, so the route that starts it is answered
 * by the test. The route is silent-token-refresh.spec.ts.
 *
 * @see src/components/Portfolio/PortfolioUnavailable.tsx
 */

import { expect, test } from '../fixtures/coverage'
import {
  useGitHubScenario,
  useSpentTokenRefresh,
} from '../helpers/github-scenario'

test.describe('A page whose GitHub token is refused', () => {
  test.use({ storageState: 'e2e/.auth/user.json' })

  for (const { address, next } of [
    {
      address: '/inbox?view=all&q=git',
      next: '%2Finbox%3Fview%3Dall%26q%3Dgit',
    },
    { address: '/focus', next: '%2Ffocus' },
    { address: '/cockpit', next: '%2Fcockpit' },
    { address: '/vigil', next: '%2Fvigil' },
  ]) {
    test(`${address} gets a new token without a press, and leads back to the same address`, async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'token-rejected')
      await page
        .context()
        .route('**/api/auth/github/refresh**', async (route) =>
          route.fulfill({ contentType: 'text/html', body: 'GitHub is asked' }),
        )

      // Act
      await page.goto(address)

      // Assert
      await expect(page.getByText('GitHub is asked')).toBeVisible()
      await expect(page).toHaveURL(`/api/auth/github/refresh?next=${next}`)
    })
  }

  test('shows the repositories when it is back with a new token, and Back leads to the page before it', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/settings')
    await useGitHubScenario(page, 'token-rejected')
    await page
      .context()
      .route('**/api/auth/github/refresh**', async (route) => {
        // GitHub and /auth/callback: a new token, and back to `next`
        await page.context().clearCookies({ name: 'gh_token_default' })
        await useSpentTokenRefresh(page)
        const next = new URL(route.request().url()).searchParams.get('next')
        await route.fulfill({
          contentType: 'text/html',
          body: `<script>location.replace(${JSON.stringify(next)})</script>`,
        })
      })

    // Act
    await page.getByRole('link', { name: 'Vigil', exact: true }).click()

    // Assert
    await expect(page.getByRole('heading', { name: 'Build red' })).toBeVisible()
    await expect(page).toHaveURL('/vigil')

    // Act
    await page.goBack()

    // Assert
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  })

  for (const path of ['/inbox', '/focus', '/cockpit', '/vigil']) {
    test(`${path} asks the user to sign in when a new token was refused too, and leads back there`, async ({
      page,
    }) => {
      // Arrange
      await useGitHubScenario(page, 'token-rejected')
      await useSpentTokenRefresh(page)
      await page.goto(path)

      // Act
      await page.getByRole('link', { name: 'Sign in' }).click()

      // Assert
      await expect(page).toHaveURL(`/login?next=${path}`)
      await expect(
        page.locator('input[name="next"]').filter({ visible: false }),
      ).toHaveValue(path)
    })
  }
})
