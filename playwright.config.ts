import { defineConfig, devices } from '@playwright/test'

import { refusedRunReason } from './e2e/helpers/refused-run-reason'
import { removeBunNodeFromPath } from './e2e/helpers/remove-bun-node-from-path'
import { E2E_SUPABASE_URL } from './e2e/helpers/supabase-url'

/**
 * Playwright E2E Test Configuration for GitBox
 *
 * Features:
 * - Real local Supabase database for data persistence tests, on a stack of its
 *   own (`scripts/e2e-stack.sh`). The scripts reset it before they start
 *   Playwright; in CI the workflow has just built it
 * - MSW for GitHub API mocking (external API stability)
 * - Auth setup with cookie injection for Supabase + GitHub OAuth
 * - Separate projects for authenticated vs unauthenticated tests
 * - V8 code coverage collection with monocart-reporter
 */

const refusal = refusedRunReason({
  args: process.argv.slice(2),
  isBun: Boolean(process.versions.bun),
  env: process.env,
})
if (refusal) throw new Error(refusal)

// The test runner runs on Bun (`pnpm e2e`), everything it starts runs on Node.
if (process.versions.bun) {
  // `bunx --bun` puts a `node` that is Bun first on PATH, and `webServer`
  // inherits it: `next build` and `next start` would run on Bun, while
  // production runs on Node.
  process.env.PATH = removeBunNodeFromPath(
    process.env.PATH ?? '',
    process.execPath,
  )
}

/** Path to store authenticated state for reuse across tests */
const AUTH_FILE = 'e2e/.auth/user.json'

/** Local Supabase configuration. Every local stack has these keys. */
const LOCAL_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
/** Local demo service-role key. Account deletion is the one server path that uses it. */
const LOCAL_SUPABASE_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
/**
 * The port of the app under test. Never 3008, where a developer uses the app
 * while the tests run. Each shard of scripts/e2e-parallel.sh has its own.
 */
const appPort = process.env.E2E_SHARD_PORT || '3108'
/** This app. A shell variable wins over the production URL in `.env.production`. */
const LOCAL_SITE_URL = `http://localhost:${appPort}`

/**
 * What the MCP endpoint (`/api/mcp`) confirms repositories with, at the mock
 * GitHub. Not a real secret. Who calls the endpoint is checked by the local
 * Supabase Auth.
 */
const E2E_MCP_GITHUB_TOKEN = 'mock-github-provider-token-for-testing'

/**
 * Parallel mode configuration.
 * When E2E_PARALLEL_MODE is set, the orchestrator script (scripts/e2e-parallel.sh)
 * manages the servers. Each shard gets its own Next.js server on a unique port
 * via E2E_SHARD_PORT.
 */
const isParallelMode = !!process.env.E2E_PARALLEL_MODE

/**
 * The folder of this shard, inside `test-results` and `blob-report`. The setup
 * project, run by hand for an app that is up already, is no shard and must not
 * empty the folder of one.
 */
const shardFolder = `shard-${process.env.SHARD_INDEX || 'setup'}`

export default defineConfig({
  testDir: './e2e',

  /**
   * Traces, videos and screenshots. Playwright removes the whole folder before
   * the first test. The shards run in one checkout, so each has its own: with
   * one for all, a shard failed with EPERM when another removed the folder at
   * the same moment, and lost its results to one that started later (#389).
   */
  outputDir: isParallelMode
    ? `./test-results/${shardFolder}`
    : './test-results',

  /**
   * Disable full parallel execution for database state consistency.
   * Tests share the same database, so they must run sequentially
   * within each worker to avoid race conditions.
   */
  fullyParallel: false,

  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,

  /**
   * Worker configuration:
   * - CI: 1 worker per shard for database state consistency
   * - Local: 1 worker (during migration, can increase after verification)
   *
   * Note: With real database, parallel workers need careful test isolation.
   * Starting with 1 worker for reliability, can optimize later.
   */
  workers: process.env.CI ? 1 : 1,

  /**
   * Fail the test run if any tests are flaky (passed only after retry).
   * This enforces test reliability — flaky tests must be fixed, not ignored.
   */
  failOnFlakyTests: true,

  /**
   * Reporters:
   * - CI: blob (for shard merging) + monocart (for coverage)
   * - Local: list + monocart (for coverage)
   *
   * NOTE: blob reporter is required for CI sharding. It generates
   * `blob-report/` directory with test results that are merged by
   * `playwright merge-reports` in the merge-reports job.
   */
  reporter: isParallelMode
    ? [
        [
          'blob',
          {
            outputDir: `./blob-report/${shardFolder}`,
          },
        ],
      ]
    : process.env.CI
      ? [
          ['blob'],
          [
            'monocart-reporter',
            {
              name: 'GitBox E2E Coverage Report',
              outputFile: './coverage-e2e/index.html',
              coverage: {
                reports: [
                  ['v8'],
                  ['html', { subdir: 'istanbul' }],
                  ['lcovonly', { file: 'lcov.info' }],
                  ['text-summary'],
                  ['json-summary', { file: 'coverage-summary.json' }],
                ],
                entryFilter: {
                  '**/node_modules/**': false,
                  '**/_next/static/chunks/webpack*': false,
                  '**/_next/static/chunks/polyfills*': false,
                  '**/_next/static/**': true,
                },
                sourceFilter: {
                  // Exclude: Server-side only code (E2E cannot trigger)
                  '**/lib/actions/**': false,
                  '**/lib/supabase/**': false,
                  '**/app/auth/callback/**': false,
                  '**/instrumentation*.ts': false,
                  '**/sentry.*.config.ts': false,
                  // Exclude: Test/dev infrastructure
                  '**/tests/**': false,
                  '**/mocks/**': false,
                  '**/*.spec.ts': false,
                  '**/*.test.ts': false,
                  '**/*.test.tsx': false,
                  '**/*.stories.tsx': false,
                  '**/.storybook/**': false,
                  // Exclude: Config & build
                  '**/*.config.ts': false,
                  '**/*.config.js': false,
                  '**/*.config.mjs': false,
                  '**/node_modules/**': false,
                  '**/.next/**': false,
                  // Include: Client code
                  '**/app/**': true,
                  '**/components/**': true,
                  '**/lib/**': true,
                  '**/packages/**': true,
                },
                sourcePath: (filePath: string) => {
                  return filePath
                    .replace(/^webpack:\/\/gitbox\//, '')
                    .replace(/^\.\//g, '')
                },
              },
            },
          ],
        ]
      : [
          ['list'],
          [
            'monocart-reporter',
            {
              name: 'GitBox E2E Coverage Report',
              outputFile: './coverage-e2e/index.html',
              coverage: {
                reports: [
                  ['v8'],
                  ['html', { subdir: 'istanbul' }],
                  ['lcovonly', { file: 'lcov.info' }],
                  ['text-summary'],
                  ['json-summary', { file: 'coverage-summary.json' }],
                ],
                entryFilter: {
                  '**/node_modules/**': false,
                  '**/_next/static/chunks/webpack*': false,
                  '**/_next/static/chunks/polyfills*': false,
                  '**/_next/static/**': true,
                },
                sourceFilter: {
                  // Exclude: Server-side only code (E2E cannot trigger)
                  '**/lib/actions/**': false,
                  '**/lib/supabase/**': false,
                  '**/app/auth/callback/**': false,
                  '**/instrumentation*.ts': false,
                  '**/sentry.*.config.ts': false,
                  // Exclude: Test/dev infrastructure
                  '**/tests/**': false,
                  '**/mocks/**': false,
                  '**/*.spec.ts': false,
                  '**/*.test.ts': false,
                  '**/*.test.tsx': false,
                  '**/*.stories.tsx': false,
                  '**/.storybook/**': false,
                  // Exclude: Config & build
                  '**/*.config.ts': false,
                  '**/*.config.js': false,
                  '**/*.config.mjs': false,
                  '**/node_modules/**': false,
                  '**/.next/**': false,
                  // Include: Client code
                  '**/app/**': true,
                  '**/components/**': true,
                  '**/lib/**': true,
                  '**/packages/**': true,
                },
                sourcePath: (filePath: string) => {
                  return filePath
                    .replace(/^webpack:\/\/gitbox\//, '')
                    .replace(/^\.\//g, '')
                },
              },
            },
          ],
        ],

  timeout: 30000,

  use: {
    baseURL: LOCAL_SITE_URL,
    /**
     * After a load React keeps the streamed copy of the page in a hidden
     * element (`<div hidden id="S:1">`) for up to 300 ms, beside the page it
     * has drawn already. Without this a locator finds both copies, and the
     * test fails at random with "resolved to 2 elements" (#360).
     * A test about a hidden element asks for it: `.filter({ visible: false })`.
     */
    locateOnlyVisible: true,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    /**
     * Setup project: Injects auth cookies to bypass OAuth flow.
     * Runs before authenticated tests.
     */
    {
      name: 'setup',
      testMatch: 'auth.setup.ts',
    },

    /**
     * Unauthenticated tests: Landing page, login page, etc.
     * These don't require authentication state.
     */
    {
      name: 'unauthenticated',
      use: {
        ...devices['Desktop Chrome'],
      },
      testMatch: '**/unauthenticated/**/*.spec.ts',
    },

    /**
     * Logged-in tests: Tests that require authenticated state.
     * Depends on 'setup' project and uses its stored auth state.
     */
    {
      name: 'logged-in',
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: AUTH_FILE,
      },
      testMatch: '**/logged-in/**/*.spec.ts',
      // The run of scripts/e2e-parallel.sh beside the shards. A filter of the
      // project holds together with a `--grep` of the command line.
      grep: process.env.E2E_REAL_AUTH_ONLY ? /@real-auth/ : /.*/,
    },
  ],

  /**
   * webServer: Build and start a local Next.js server.
   *
   * Configuration:
   * - Uses a local Supabase stack for real database testing
   * - MSW enabled for GitHub API mocking only (external API stability)
   * - APP_ENV=test enables test mode auth bypass
   *
   * CRITICAL: NEXT_PUBLIC_* vars must be set at BUILD time because Next.js
   * inlines them during the build process. `pnpm build` reads
   * `.env.production` ahead of `.env`, so this env also sets an empty
   * Sentry token (no source-map upload), the local site URL, and the local
   * service-role key. The same env is what `next start` reads.
   *
   * NOTE: reuseExistingServer is set to false to ALWAYS use a fresh server
   * with correct test environment variables.
   *
   * Disabled in parallel mode — the orchestrator manages servers externally.
   */
  webServer: isParallelMode
    ? undefined
    : {
        // The CI workflow has built the app in a step of its own
        command: `${process.env.CI ? '' : 'pnpm build && '}pnpm exec next start -p ${appPort}`,
        url: LOCAL_SITE_URL,
        reuseExistingServer: false,
        timeout: 120000,
        env: {
          NEXT_PUBLIC_ENABLE_MSW_MOCK: 'true',
          APP_ENV: 'test',
          NEXT_PUBLIC_SUPABASE_URL: E2E_SUPABASE_URL,
          // Server clients prefer this over the public URL, which is inlined
          // at build time. The parallel servers set it per shard.
          SUPABASE_URL: E2E_SUPABASE_URL,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: LOCAL_SUPABASE_ANON_KEY,
          SUPABASE_SERVICE_ROLE_KEY: LOCAL_SUPABASE_SERVICE_ROLE_KEY,
          NEXT_PUBLIC_SITE_URL: LOCAL_SITE_URL,
          // Empty on purpose: a set variable wins over `.env.production`.
          SENTRY_AUTH_TOKEN: '',
          GITBOX_MCP_GITHUB_TOKEN: E2E_MCP_GITHUB_TOKEN,
        },
      },
})
