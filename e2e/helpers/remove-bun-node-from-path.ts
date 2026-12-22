import { existsSync, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'

/**
 * Drops from a `PATH` every folder whose `node` is really Bun.
 *
 * `bunx --bun` puts such a folder first, and every child process inherits it:
 * `next build`, `next start` and `pnpm db:reset` would run on Bun, while
 * production runs on Node. `playwright.config.ts` calls this before Playwright
 * starts its first child process.
 *
 * @param searchPath - A `PATH` value.
 * @param bunExecutable - The Bun that runs the tests (`process.execPath`).
 * @returns `searchPath` without those folders, the others in the same order.
 * @example
 * // /tmp/bun-node-1a2b/node is a link to /opt/bun
 * removeBunNodeFromPath('/tmp/bun-node-1a2b:/usr/bin', '/opt/bun') // => '/usr/bin'
 */
export function removeBunNodeFromPath(
  searchPath: string,
  bunExecutable: string,
): string {
  const bun = statSync(bunExecutable)

  return searchPath
    .split(delimiter)
    .filter((folder) => {
      const nodeFile = join(folder, 'node')
      if (!existsSync(nodeFile)) return true
      // `statSync` follows links, so a symlink and a hard link to Bun both match.
      const node = statSync(nodeFile)
      return node.ino !== bun.ino || node.dev !== bun.dev
    })
    .join(delimiter)
}
