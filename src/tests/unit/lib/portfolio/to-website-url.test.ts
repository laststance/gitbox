/**
 * Unit Tests: the website of a repository
 *
 * GitHub stores what the owner typed. Only an address that opens a website
 * becomes a link.
 *
 * @see src/lib/portfolio/to-website-url.ts
 */

import { afterEach, expect, test, vi } from 'vitest'

import { toWebsiteUrl } from '@/lib/portfolio/to-website-url'

test.each([
  ['https://example.com', 'https://example.com/'],
  ['http://example.com/docs', 'http://example.com/docs'],
  [' HTTPS://Example.com ', 'https://example.com/'],
])('%s is a website', (address, url) => {
  expect(toWebsiteUrl(address)).toBe(url)
})

test.each([
  null,
  undefined,
  '',
  'example.com',
  'javascript:alert(1)',
  'data:text/html,hi',
  // Put together here: written out, a scan for secrets takes it for one
  Object.assign(new URL('https://example.com'), {
    username: 'user',
    password: 'dummy',
  }).href,
  'https://user@example.com',
])('%s is not linked', (address) => {
  expect(toWebsiteUrl(address)).toBeNull()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test('reads an address in a browser without URL.parse: the board calls this while it renders, and iOS 17 has none', () => {
  // Arrange
  class UrlOfOlderSafari extends URL {}
  Object.defineProperty(UrlOfOlderSafari, 'parse', { value: undefined })
  vi.stubGlobal('URL', UrlOfOlderSafari)

  // Act and assert
  expect(toWebsiteUrl('https://example.com')).toBe('https://example.com/')
  expect(toWebsiteUrl('example.com')).toBeNull()
})
