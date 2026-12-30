import type { Page } from '@playwright/test'

/**
 * What the mock GitHub does differently for one test
 * (`mocks/handlers/github.ts`).
 *
 * - `token-rejected`: it does not know the token any more. The user and each
 *   repository answer 401
 * - `many-repositories`: the account has 60 repositories
 * - `long-name`: one repository more, with a name of 100 letters
 * - `counts-held`: the counts of issues and pull requests do not arrive
 * - `counts-failing`: it answers the counts with an error
 * - `ci-failing`: CI fails for `testuser/private-project`, where nothing else
 *   is open, and for `octocat/hello-world`. Bots pushed to both, and to
 *   `laststance/nsx`. Without this scenario no repository has CI
 * - `ci-held`: CI and the last human commits do not arrive
 * - `ci-unanswered`: it answers them with an error
 * - `ci-refused`: the token may not read the checks of
 *   `testuser/private-project`
 * - `list-failing`: it answers the list of repositories with an error
 * - `vigil-lanes`: the account has seven repositories more, one for each lane of
 *   the page `/vigil` and two that are quiet: `testuser/red-build`,
 *   `red-schedule`, `visited`, `broken-updates`, `bots-only`, `calm`, `asleep`
 * - `vigil-unanswered`: it answers the commits that page asks for with an error
 */
type GitHubScenario =
  | 'token-rejected'
  | 'many-repositories'
  | 'long-name'
  | 'counts-held'
  | 'counts-failing'
  | 'ci-failing'
  | 'ci-held'
  | 'ci-unanswered'
  | 'ci-refused'
  | 'list-failing'
  | 'vigil-lanes'
  | 'vigil-unanswered'

/**
 * Picks what the mock GitHub answers to the pages this test opens.
 *
 * GitHub is asked by the server, where `page.route` does not reach. The
 * scenario travels in the token cookie the server reads, so other tests keep
 * the usual answers. Call it before the page is opened.
 *
 * @param page - The page of the test.
 * @param scenario - See {@link GitHubScenario}.
 * @example
 * await useGitHubScenario(page, 'many-repositories')
 * await page.goto('/inbox')
 */
export async function useGitHubScenario(
  page: Page,
  scenario: GitHubScenario,
): Promise<void> {
  await page.context().addCookies([
    {
      // The name for the local Supabase (getGitHubTokenCookieName)
      name: 'gh_token_default',
      value: `mock-github-provider-token-for-testing.${scenario}`,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
    },
  ])
}
