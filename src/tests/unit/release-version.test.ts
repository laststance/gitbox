/**
 * Unit Tests: the version of a release
 *
 * `VERSION` holds four numbers, `package.json` the first three of them, because
 * npm allows no fourth. A release writes both. On 2026-12-28 two of them
 * changed `VERSION` alone, and nothing said so.
 *
 * @see VERSION
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, test } from 'vitest'

test('package.json has the first three numbers of VERSION', () => {
  // Arrange
  const release = readFileSync(join(process.cwd(), 'VERSION'), 'utf8').trim()
  const { version } = JSON.parse(
    readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
  ) as { version: string }

  // Act
  const firstThreeNumbers = /^(\d+\.\d+\.\d+)\.\d+$/.exec(release)?.[1]

  // Assert
  expect(version).toBe(firstThreeNumbers)
})
