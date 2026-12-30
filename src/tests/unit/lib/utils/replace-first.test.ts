/**
 * Unit Tests: the list a save of the Set Website dialog makes
 *
 * @see src/lib/utils/replace-first.ts
 */

import { expect, test } from 'vitest'

import { replaceFirst } from '@/lib/utils/replace-first'

test.each([
  [['a', 'b'], 'c', ['c', 'b']],
  [['a', 'b'], null, ['b']],
  [['a'], null, []],
  [[], 'c', ['c']],
  [[], null, []],
])('makes of %j with %j the list %j', (items, first, expected) => {
  expect(replaceFirst(items, first)).toEqual(expected)
})
