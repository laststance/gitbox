/**
 * Unit Tests: the repository in the address of a page over all boards
 *
 * @see src/lib/portfolio/is-named.ts
 */

import { describe, expect, test } from 'vitest'

import { isNamed } from '@/lib/portfolio/is-named'

describe('the repository in the address', () => {
  test('is found in any letter case, as on GitHub', () => {
    expect(
      isNamed({ owner: 'laststance', name: 'gitbox' }, 'LastStance/GitBox'),
    ).toBe(true)
  })

  test.each(['', 'laststance', 'laststance/gitbox-v2', 'octocat/gitbox'])(
    'is not found by "%s"',
    (fullName) => {
      expect(isNamed({ owner: 'laststance', name: 'gitbox' }, fullName)).toBe(
        false,
      )
    },
  )
})
