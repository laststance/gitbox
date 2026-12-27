/**
 * Unit Tests: which ways of starting Playwright are refused
 *
 * A local run that bypasses `pnpm e2e` resets nothing and holds no lock: it
 * writes into the database of a run that is going on in another checkout.
 *
 * @see e2e/helpers/refused-run-reason.ts
 */

import { expect, test } from 'vitest'

import { refusedRunReason } from '../../../../e2e/helpers/refused-run-reason'

test('a local run that holds no lock is refused and names the two commands', () => {
  // Act
  const reason = refusedRunReason({ args: ['test'], isBun: true, env: {} })

  // Assert
  expect(reason).toBe(
    'The E2E tests share one Supabase stack, and a run has to lock it. Use `pnpm e2e` or `pnpm e2e:parallel`.',
  )
})

test('a run on Node is refused, also in CI', () => {
  // Act
  const reason = refusedRunReason({
    args: ['test', '--shard=1/12'],
    isBun: false,
    env: { CI: 'true' },
  })

  // Assert
  expect(reason).toBe(
    'The E2E tests run on Bun. Use `pnpm e2e` or `pnpm e2e:parallel`.',
  )
})

test.each([
  [
    'pnpm e2e or pnpm e2e:parallel, which hold the lock',
    { E2E_LOCK_HELD: '1' },
  ],
  ['a CI job, which has a machine of its own', { CI: 'true' }],
])('%s runs the tests', (_name, env) => {
  // Act
  const reason = refusedRunReason({ args: ['test'], isBun: true, env })

  // Assert
  expect(reason).toBeNull()
})

test('a local run against an app that is up already is refused too', () => {
  // Act
  const reason = refusedRunReason({
    args: ['test'],
    isBun: true,
    env: { E2E_PARALLEL_MODE: '1' },
  })

  // Assert
  expect(reason).toContain('a run has to lock it')
})

test.each([
  [
    'beside the specs',
    ['--project=setup', '--project=logged-in'],
    { E2E_PARALLEL_MODE: '1' },
  ],
  ['when Playwright has to start the app', ['--project=setup'], {}],
])('the setup project %s is refused like the specs', (_name, projects, env) => {
  // Act
  const reason = refusedRunReason({
    args: ['test', ...projects],
    isBun: true,
    env,
  })

  // Assert
  expect(reason).toContain('a run has to lock it')
})

test('a run that an editor starts is refused where the specs would run', () => {
  // Act: the worker process of `playwright test-server`, which runs on Node
  const reason = refusedRunReason({
    args: [],
    isBun: false,
    env: { TEST_WORKER_INDEX: '0' },
  })

  // Assert
  expect(reason).toBe(
    'The E2E tests run on Bun. Use `pnpm e2e` or `pnpm e2e:parallel`.',
  )
})

test('the worker processes of a run that may go on are not refused', () => {
  // Act
  const reason = refusedRunReason({
    args: [],
    isBun: true,
    env: { TEST_WORKER_INDEX: '0' },
  })

  // Assert
  expect(reason).toBeNull()
})

test('writing the sign-in cookies needs no lock', () => {
  // Act
  const reason = refusedRunReason({
    args: ['test', 'e2e/auth.setup.ts', '--project=setup'],
    isBun: true,
    env: { E2E_PARALLEL_MODE: '1' },
  })

  // Assert
  expect(reason).toBeNull()
})

test.each([[['test', '--list']], [['merge-reports']], [['test-server']], [[]]])(
  'playwright %j may load the configuration without a lock, on Node too',
  (args) => {
    // Act
    const reason = refusedRunReason({ args, isBun: false, env: {} })

    // Assert
    expect(reason).toBeNull()
  },
)
