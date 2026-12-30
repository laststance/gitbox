/**
 * Unit Tests: where the title of a card leads
 *
 * @see src/components/Board/find-title-url.ts
 */

import { describe, expect, test } from 'vitest'

import {
  findTitleUrl,
  readStoredHomepage,
} from '@/components/Board/find-title-url'

const PANDABREW = { repoOwner: 'laststance', repoName: 'pandabrew' }

describe('findTitleUrl', () => {
  test('opens the saved website before the one given on GitHub', () => {
    expect(
      findTitleUrl({
        ...PANDABREW,
        meta: { homepage: 'https://github-says.test/' },
        websiteLinks: [
          'https://pandabrew.laststance.io/',
          'https://second.test/',
        ],
      }),
    ).toBe('https://pandabrew.laststance.io/')
  })

  test('opens the website given on GitHub when none is saved', () => {
    expect(
      findTitleUrl({
        ...PANDABREW,
        meta: { homepage: 'https://github-says.test/' },
        websiteLinks: [],
      }),
    ).toBe('https://github-says.test/')
  })

  test('opens the GitHub page of a repository without a website', () => {
    expect(
      findTitleUrl({ ...PANDABREW, meta: {}, websiteLinks: undefined }),
    ).toBe('https://github.com/laststance/pandabrew')
  })
})

describe('readStoredHomepage', () => {
  // The owner of a card can write its `meta` past the app
  test.each([
    ['a script', { homepage: 'javascript:alert(1)' }],
    ['a number', { homepage: 42 }],
    ['no website', { stars: 1 }],
    ['nothing', null],
  ])('gives no address for %s', (_name, meta) => {
    expect(readStoredHomepage(meta)).toBeNull()
  })
})
