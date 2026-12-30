/**
 * Unit Tests: DESIGN.md has the values of globals.css
 *
 * A skill or an agent that designs for GitBox reads the block at the top of
 * DESIGN.md and not the CSS. A value that is out of date there ends up in a
 * new screen.
 *
 * @see DESIGN.md
 * @see src/styles/globals.css
 */

import { readFileSync } from 'node:fs'

import { expect, test } from 'vitest'

const styles = readFileSync('src/styles/globals.css', 'utf8')
const [, tokens = ''] = readFileSync('DESIGN.md', 'utf8').split('---\n')

/** The `oklch()` values of one block of globals.css, by the name of the variable. */
function readBlock(selector: string): [string, string][] {
  const start = styles.indexOf(`\n${selector} {`)
  const block = styles.slice(start, styles.indexOf('\n}', start))
  return Array.from(
    block.matchAll(/^ {2}--([a-z-]+): (oklch\([^;]+\));/gm),
    ([, name, value]) => [name!, value!],
  )
}

/** The entries of one group of the block at the top of DESIGN.md. */
function readGroup(name: string): Record<string, string> {
  const start = tokens.indexOf(`${name}:\n`)
  const [, ...lines] = tokens.slice(start).split('\n')
  const end = lines.findIndex((line) => !line.startsWith('  '))
  return Object.fromEntries(
    lines
      .slice(0, end)
      .map((line) => /^ {2}([a-z-]+): '([^']+)'$/.exec(line)?.slice(1) ?? []),
  )
}

// Value: protects=DESIGN.md names the colors the app has; fails_when=a color of System light or dark is changed, added or deleted in one of the two files only; why_new=new file; seam=none; no_claim=that the text of DESIGN.md is right, and the 14 themes, which it links to
test('DESIGN.md has every color of System light and System dark', () => {
  const light = readBlock(':root')
  const dark = readBlock('.dark')

  expect(light.length).toBeGreaterThan(25)
  expect(readGroup('colors')).toEqual(
    Object.fromEntries([
      ...light,
      ...dark.map(([name, value]) => [`dark-${name}`, value]),
    ]),
  )
})

// Value: protects=as above, for the corners; fails_when=--radius or one of its steps changes in one of the two files only; why_new=new file; seam=none; no_claim=that a part uses the right step
test('DESIGN.md has the corners that follow from --radius', () => {
  const base = Number(/--radius: ([\d.]+)rem/.exec(styles)?.[1]) * 16
  const steps = Array.from(
    styles.matchAll(
      /--radius-([a-z]+): (?:calc\(var\(--radius\) ([+-]) (\d+)px\)|var\(--radius\));/g,
    ),
    ([, name, sign, px]) => [
      name,
      `${base + (px ? Number(`${sign}${px}`) : 0)}px`,
    ],
  )

  expect(base).toBe(10)
  expect(readGroup('rounded')).toEqual(Object.fromEntries(steps))
})
