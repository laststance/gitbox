/**
 * Unit Tests: the paths in `.coderabbit.yaml`
 *
 * CodeRabbit reads a path instruction only for the files its pattern matches,
 * and says nothing when that is none. After the code moved to `src/`, the
 * instructions for `tests/` and `lib/actions/` were read for no file for months
 * (#391).
 *
 * @see .coderabbit.yaml
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, matchesGlob } from 'node:path'

import { describe, expect, test } from 'vitest'

describe('the path instructions for CodeRabbit', () => {
  test('are each about files this repository has', () => {
    // Arrange
    const config = readFileSync(join(process.cwd(), '.coderabbit.yaml'), 'utf8')
    const patterns = Array.from(
      config.matchAll(/^ {4}- path: '(.+)'$/gm),
      ([, pattern = '']) => pattern,
    )
    const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
      .trim()
      .split('\n')

    // Act
    const patternsWithoutFile = patterns.filter(
      (pattern) => !files.some((file) => matchesGlob(file, pattern)),
    )

    // Assert
    expect(patterns).toHaveLength(5)
    expect(patternsWithoutFile).toEqual([])
  })
})
