/**
 * Names of repositories stay out of what the browser reports
 *
 * `/cockpit?repo=…` names the open repository, which can be a private one.
 * The browser reports the page in two ways a test can see: the `Referer` of
 * each request of the page, which Sentry records on the server, and the page
 * view of Vercel Web Analytics. Sentry itself is off in this build; its
 * reports are tested in `src/tests/unit/lib/telemetry/`.
 *
 * @see src/lib/telemetry/remove-names.ts
 */

import { expect, test } from '../fixtures/coverage'

const PAGE = '/cockpit?repo=testuser%2Ftest-repo'

test.describe('Repository names in the address of a page', () => {
  test.use({
    storageState: 'e2e/.auth/user.json',
    // The worker of MSW would fetch the script of Vercel Web Analytics itself,
    // past `page.route`, on each run where it is ready first
    serviceWorkers: 'block',
  })

  test('requests of the page name its origin only as the page they come from', async ({
    page,
    baseURL,
  }) => {
    // Arrange
    await page.goto(PAGE)
    await expect(
      page.getByRole('dialog', { name: 'testuser/test-repo' }),
    ).toBeVisible()
    const sentRequest = page.waitForRequest('**/api/csp-report')

    // Act: a request to GitBox, as the router and Server Actions send them
    await page.evaluate(async () => {
      await fetch('/api/csp-report', { method: 'POST', body: 'no report' })
    })
    const headers = await (await sentRequest).allHeaders()

    // Assert
    expect(headers.referer).toBe(`${baseURL}/`)
  })

  test('a page view is counted under the path of the page', async ({
    page,
    baseURL,
  }) => {
    // Arrange: stands in for Vercel's script, which only their servers have.
    // It takes the queue as that script does: in order, `beforeSend` first.
    await page.route('**/_vercel/insights/script.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `
          let beforeSend = (event) => event
          window.sentPageViews = []
          const take = ([name, value]) => {
            if (name === 'beforeSend') beforeSend = value
            if (name === 'pageview') {
              const event = { type: 'pageview', url: location.href }
              window.sentPageViews.push(beforeSend(event).url)
            }
          }
          window.vaq.forEach(take)
          window.va = (...entry) => take(entry)
        `,
      }),
    )

    // Act
    await page.goto(PAGE)

    // Assert
    await expect
      .poll(async () =>
        page.evaluate(
          () => (window as { sentPageViews?: string[] }).sentPageViews,
        ),
      )
      .toEqual([`${baseURL}/cockpit`])
  })
})
