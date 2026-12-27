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
 * built nothing and touched no database. Only `playwright test` is refused:
 * `--list` runs no test, and `merge-reports` and the editor's `test-server`
 * are other commands. `--project=setup` alone, for an app that is up already,
 * only writes the sign-in cookies.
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
  if (args[0] !== 'test' || args.includes('--list')) return null

  // A run on Node passes too, so nobody would notice it
  if (!isBun) {
    return 'The E2E tests run on Bun. Use `pnpm e2e` or `pnpm e2e:parallel`.'
  }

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
