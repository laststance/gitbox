/**
 * Unit Tests: how the address behind a card's title is written
 *
 * @see src/lib/utils/show-address.ts
 */

import { expect, test } from 'vitest'

import { showAddress } from '@/lib/utils/show-address'

test.each([
  ['https://pandabrew.laststance.io/', 'pandabrew.laststance.io'],
  ['https://github.com/laststance/gitbox', 'github.com/laststance/gitbox'],
  ['https://a.test/docs/', 'a.test/docs/'],
  ['https://a.test/?tab=1', 'a.test/?tab=1'],
  ['http://a.test/', 'http://a.test'],
  ['http://localhost:3008/boards', 'http://localhost:3008/boards'],
])('writes %s as %s', (address, shownAddress) => {
  expect(showAddress(address)).toBe(shownAddress)
})
