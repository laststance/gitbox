/**
 * Unit Tests: names of repositories leave the texts this app reports
 *
 * A failure here means that the name of a private repository, or a search
 * text, can reach Sentry or Vercel Web Analytics.
 *
 * @see src/lib/telemetry/remove-names.ts
 */

import { describe, expect, test } from 'vitest'

import { removeNames, removeNamesDeep } from '@/lib/telemetry/remove-names'

describe('names in a text', () => {
  test.each([
    [
      'the repository a page has open',
      '/cockpit?repo=org%2Fsecret',
      '/cockpit',
    ],
    [
      'the search text, with the host in front',
      'https://gitbox-laststance.vercel.app/inbox?q=secret&view=all#secret',
      'https://gitbox-laststance.vercel.app/inbox',
    ],
    [
      'the order Sentry Replay writes: hash before query',
      'https://gitbox-laststance.vercel.app/inbox#secret?q=secret',
      'https://gitbox-laststance.vercel.app/inbox',
    ],
    [
      'an address inside the address of the sign-in page',
      '/login?next=%2Fcockpit%3Frepo%3Dorg%252Fsecret',
      '/login',
    ],
    ['a search text with quotes', "/inbox?q=it's`secret`", '/inbox'],
    [
      'an address in the middle of a message',
      'Failed to load "/inbox?q=secret" (404)',
      'Failed to load "/inbox" (404)',
    ],
    [
      'a request to GitHub',
      'GET https://api.github.com/repos/org/secret/commits?per_page=1',
      'GET https://api.github.com/repos/[owner]/[repo]/commits',
    ],
    [
      'the path of that request alone',
      '/repos/org/secret',
      '/repos/[owner]/[repo]',
    ],
    [
      'a link to GitHub',
      'https://github.com/org/secret/issues',
      'https://github.com/[owner]/[repo]/issues',
    ],
    [
      'the label of a pressed button',
      'div > button.peer[aria-label="Details of org/secret"][type="button"]',
      'div > button.peer[aria-label][type="button"]',
    ],
    [
      'a label with a bracket in the name of a board',
      'a[aria-label="On [Work], which holds org/secret"][type="button"]',
      'a[aria-label][type="button"]',
    ],
    [
      'a label Sentry cut off in the middle',
      'button[aria-label="Details of org/secr',
      'button[aria-label]',
    ],
  ])('takes out %s', (_what, text, expected) => {
    // Act
    const reported = removeNames(text)

    // Assert
    expect(reported).toBe(expected)
  })

  test.each([
    'Could not save the column. Try again?',
    '/board/6f1d9f6e-3a52-4f0e-9d53-0a3f4d1f7a10',
    'https://avatars.githubusercontent.com/u/5501268',
    'https://api.github.com/user/repos',
    'app:///_next/static/chunks/board.js',
    'Column #3',
  ])('keeps what names no repository: %s', (text) => {
    // Act
    const reported = removeNames(text)

    // Assert
    expect(reported).toBe(text)
  })

  test('takes a long run of slashes in a moment', () => {
    // Arrange: anybody can send such a text to the route of the CSP reports
    const text = '/'.repeat(200_000)
    const start = performance.now()

    // Act
    removeNames(text)

    // Assert
    expect(performance.now() - start).toBeLessThan(200)
  })
})

describe('names inside an object', () => {
  test('takes them out at every depth and keeps numbers, null and bytes', () => {
    // Arrange
    const bytes = new Uint8Array([47, 63, 113])
    const report = {
      request: { url: '/inbox?q=secret' },
      breadcrumbs: [{ data: { from: '/focus?repo=org%2Fsecret' } }],
      urls: ['/cockpit?repo=org%2Fsecret'],
      count: 3,
      user: null,
      recording: bytes,
    }

    // Act
    const cleaned = removeNamesDeep(report)

    // Assert
    expect(cleaned).toEqual({
      request: { url: '/inbox' },
      breadcrumbs: [{ data: { from: '/focus' } }],
      urls: ['/cockpit'],
      count: 3,
      user: null,
      recording: new Uint8Array([47, 63, 113]),
    })
  })

  test('changes the object itself, which is the one Sentry sends', () => {
    // Arrange
    const envelope = [{}, [[{ type: 'log' }, { body: '/inbox?q=secret' }]]]

    // Act
    removeNamesDeep(envelope)

    // Assert
    expect(envelope).toEqual([{}, [[{ type: 'log' }, { body: '/inbox' }]]])
  })
})
