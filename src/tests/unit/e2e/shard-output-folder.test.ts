/**
 * Unit Tests: where a run of the E2E tests writes traces, videos and screenshots
 *
 * Playwright removes its whole output folder before the first test.
 * `scripts/e2e-parallel.sh` starts one Playwright for each shard in the same
 * checkout, and one for the `@real-auth` specs after them. With one folder for
 * all, two that removed it at once ended a shard with
 * `EPERM: operation not permitted, rm '.../test-results'` before its first
 * test, and the `@real-auth` run deleted what the red tests before it had left
 * (#389).
 *
 * @see playwright.config.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

describe('the output folder of an E2E run', () => {
  beforeEach(() => {
    // Playwright takes happy-dom for a browser and asks it for source maps
    vi.stubGlobal('XMLHttpRequest', undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  test('no shard removes the traces and videos of another one', async () => {
    // Arrange
    const shards = ['1', '2', '12', 'real-auth']

    // Act
    const folders: string[] = []
    for (const shard of shards) {
      folders.push(
        await readOutputFolder({ E2E_PARALLEL_MODE: '1', SHARD_INDEX: shard }),
      )
    }

    // Assert
    expect(folders).toEqual([
      './test-results/shard-1',
      './test-results/shard-2',
      './test-results/shard-12',
      './test-results/shard-real-auth',
    ])
  })

  test('the setup project, run by hand beside the shards, empties the folder of none', async () => {
    // Arrange: `E2E_PARALLEL_MODE=1 pnpm e2e ... --project=setup` names no shard
    const setupAlone = { E2E_PARALLEL_MODE: '1', SHARD_INDEX: '' }

    // Act
    const folder = await readOutputFolder(setupAlone)

    // Assert
    expect(folder).toBe('./test-results/shard-setup')
  })

  test('a run without shards beside it uses the folder as a whole', async () => {
    // Arrange: CI names the shard too, and each has a machine of its own there
    const ciShard = { E2E_PARALLEL_MODE: '', SHARD_INDEX: '3' }

    // Act
    const folder = await readOutputFolder(ciShard)

    // Assert
    expect(folder).toBe('./test-results')
  })
})

/**
 * Loads `playwright.config.ts` anew, as each Playwright process does.
 *
 * @param env - The variables the script or the workflow starts it with.
 * @returns The configured output folder, or `'not set'`.
 * @example
 * await readOutputFolder({ E2E_PARALLEL_MODE: '1', SHARD_INDEX: '2' })
 * // => './test-results/shard-2'
 */
async function readOutputFolder(env: Record<string, string>): Promise<string> {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  vi.resetModules()
  const { default: config } = await import('../../../../playwright.config')

  return config.outputDir ?? 'not set'
}
