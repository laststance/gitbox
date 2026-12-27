/**
 * Unit Tests: the aliases `@/…` in the files of `.storybook`
 *
 * Storybook reads the aliases from `tsconfig.json`, and only for a file that
 * its `include` matches. A pattern such as `**\/*.tsx` leaves out a folder
 * whose name starts with a dot, so `.storybook/preview.tsx` had no aliases and
 * `pnpm storybook` drew no story (#383). `pnpm test` runs the same stories with
 * the aliases of `vitest.config.ts` and does not notice.
 *
 * @see tsconfig.json
 */

import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, test } from 'vitest'

describe('Storybook', () => {
  test('finds the aliases and the types for its own configuration files', () => {
    // Arrange
    const root = process.cwd()
    const { config } = ts.readConfigFile(
      join(root, 'tsconfig.json'),
      ts.sys.readFile,
    )

    // Act
    const { fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, root)

    // Assert
    expect(fileNames).toContain(join(root, '.storybook/main.ts'))
    expect(fileNames).toContain(join(root, '.storybook/preview.tsx'))
    expect(fileNames).toContain(join(root, '.storybook/vitest.setup.ts'))
  })
})
