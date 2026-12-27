/** What {@link refusedRunReason} looks at. */
interface PlaywrightStart {
  /** The arguments after `playwright`, for example `['test', '--list']`. */
  args: string[]
  isBun: boolean
  env: Record<string, string | undefined>
}

/**
 * Say why Playwright may not run the tests the way it was started.
 *
 * `playwright.config.ts` asks before anything starts, so a refused run has
 * built nothing and touched no database. The specs run in worker processes,
 * which load the configuration too: there it stops the runs an editor starts
 * through `playwright test-server`, which itself may load the file to list the
 * specs. `--list` and `merge-reports` run none. `--project=setup` alone, for an
 * app that is up already, only writes the sign-in cookies.
 *
 * @param start - How Playwright was started.
 * @returns
 * - The message to stop with
 * - `null` when the run may go on
 * @example
 * refusedRunReason({ args: ['test'], isBun: true, env: {} }) // => 'The E2E tests share ...'
 * refusedRunReason({ args: ['test'], isBun: true, env: { CI: 'true' } }) // => null
 */
export function refusedRunReason({
  args,
  isBun,
  env,
}: PlaywrightStart): string | null {
  // Playwright sets this in the processes that run the specs
  const isWorker = env.TEST_WORKER_INDEX !== undefined
  const isTestCommand = args[0] === 'test' && !args.includes('--list')
  if (!isWorker && !isTestCommand) return null

  // A run on Node passes too, so nobody would notice it. An editor's run is on
  // Node.
  if (!isBun) {
    return 'The E2E tests run on Bun. Use `pnpm e2e` or `pnpm e2e:parallel`.'
  }

  // The command that started this worker was asked already
  if (isWorker) return null

  // CI has a machine for each run
  if (env.CI || env.E2E_LOCK_HELD) return null

  // The setup project reads no database, and with E2E_PARALLEL_MODE Playwright
  // starts no server. The specs of another project beside it need the lock.
  const projects = args.filter((arg) => arg.startsWith('--project'))
  const isSetupAlone =
    projects.length === 1 && projects[0] === '--project=setup'
  if (env.E2E_PARALLEL_MODE && isSetupAlone) return null

  return 'The E2E tests share one Supabase stack, and a run has to lock it. Use `pnpm e2e` or `pnpm e2e:parallel`.'
}
