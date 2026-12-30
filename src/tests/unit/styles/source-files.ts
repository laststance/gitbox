import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'

/** One file with class names, and what is in it. */
interface SourceFile {
  name: string
  text: string
}

/**
 * Reads the source files that hold class names, without tests and stories: a
 * story may show what the app does not do. For the tests that hold a rule of
 * DESIGN.md.
 *
 * @returns Every `.ts` and `.tsx` file of `src`.
 * @example
 * readSourceFiles().find(({ name }) => name === 'button.tsx')?.text
 */
export function readSourceFiles(): SourceFile[] {
  return globSync('src/**/*.{ts,tsx}')
    .filter((path) => !/\/tests\/|\.stories\.tsx$/.test(path))
    .map((path) => ({
      name: basename(path),
      text: readFileSync(path, 'utf8'),
    }))
}

/**
 * Finds the files that break a rule, without those that may.
 *
 * @param pattern - What no class name should hold.
 * @param allowedNames - Files that hold data or a brand, by name.
 * @returns `file: what was found` for each, in the order of the files.
 * @example
 * findClassNames(/text-gray-\d+/g, ['CommentDisplay.tsx']) // => []
 */
export function findClassNames(
  pattern: RegExp,
  allowedNames: readonly string[] = [],
): string[] {
  return readSourceFiles()
    .filter(({ name }) => !allowedNames.includes(name))
    .flatMap(({ name, text }) =>
      Array.from(text.matchAll(pattern), ([found]) => `${name}: ${found}`),
    )
}
