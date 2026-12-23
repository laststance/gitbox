/**
 * Unit Tests: the PATH the E2E runner hands to `next build` and `next start`
 *
 * `bunx --bun` puts a `node` that is Bun first on PATH. When it reaches the
 * app under test, the app runs on Bun, the E2E tests can pass all the same,
 * and nothing says that they no longer test what production runs.
 *
 * @see e2e/helpers/remove-bun-node-from-path.ts
 */

import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { removeBunNodeFromPath } from '../../../../e2e/helpers/remove-bun-node-from-path'

let root = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gitbox-path-'))
})

afterEach(() => {
  rmSync(root, { recursive: true })
})

test('drops the folder whose node is Bun and keeps the others in their order', () => {
  // Arrange
  const bun = join(root, 'bun')
  writeFileSync(bun, 'bun')
  const [bunShim, realNode, noNode] = ['bun-node', 'node', 'tools'].map(
    (name) => {
      const folder = join(root, `${name}-folder`)
      mkdirSync(folder)
      return folder
    },
  ) as [string, string, string]
  symlinkSync(bun, join(bunShim, 'node'))
  writeFileSync(join(realNode, 'node'), 'node')

  // Act
  const searchPath = removeBunNodeFromPath(
    [bunShim, noNode, realNode].join(delimiter),
    bun,
  )

  // Assert
  expect(searchPath).toBe([noNode, realNode].join(delimiter))
})
