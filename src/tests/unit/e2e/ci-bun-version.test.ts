/**
 * Unit Tests: the Bun that runs the E2E tests on CI
 *
 * `e2e.yml` pins Bun with `oven-sh/setup-bun`. `supabase/setup-cli` installs a
 * Bun of its own in the same place, for its own script. While it came second,
 * CI ran the tests on that one, 1.3.10, and every developer's machine on the
 * pinned 1.5.0 (#405).
 *
 * @see .github/workflows/e2e.yml
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

describe('the E2E workflow', () => {
  test('runs the tests on the pinned Bun: no later step installs another one', () => {
    // Arrange
    const workflow = readFileSync(
      join(process.cwd(), '.github/workflows/e2e.yml'),
      'utf8',
    )

    // Act: the actions of the job that install a Bun, in their order
    const actionsWithBun = Array.from(
      workflow.matchAll(/uses: (oven-sh\/setup-bun|supabase\/setup-cli)@/g),
      ([, action = '']) => action,
    )

    // Assert
    expect(actionsWithBun).toEqual(['supabase/setup-cli', 'oven-sh/setup-bun'])
  })

  test('pins the Bun version README.md asks a developer for', () => {
    // Arrange
    const readFromRoot = (path: string): string =>
      readFileSync(join(process.cwd(), path), 'utf8')

    // Act
    const pinned = /bun-version: (\S+)/.exec(
      readFromRoot('.github/workflows/e2e.yml'),
    )?.[1]
    const documented = /Bun (\d+\.\d+\.\d+)/.exec(
      readFromRoot('README.md'),
    )?.[1]

    // Assert: raise this value together with the pin and README.md
    expect([pinned, documented]).toEqual(['1.5.0', '1.5.0'])
  })
})
