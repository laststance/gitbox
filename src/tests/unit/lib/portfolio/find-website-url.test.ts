/**
 * Unit Tests: which address is the website of a repository
 *
 * @see src/lib/portfolio/find-website-url.ts
 */

import { describe, expect, test } from 'vitest'

import { findDeploymentUrl } from '@/lib/portfolio/find-deployment-url'
import {
  findWebsiteLinks,
  findWebsiteUrl,
} from '@/lib/portfolio/find-website-url'

describe('findWebsiteUrl', () => {
  test('takes the saved Website link before the website given on GitHub', () => {
    expect(
      findWebsiteUrl({
        links: [
          { type: 'vercel', url: 'https://vercel.com/laststance/pandabrew' },
          { type: 'website', url: 'https://pandabrew.laststance.io' },
        ],
        websiteUrl: 'https://github-says.test/',
      }),
    ).toBe('https://pandabrew.laststance.io/')
  })

  test('takes the website given on GitHub when only the dashboard of the host is saved', () => {
    expect(
      findWebsiteUrl({
        links: [{ type: 'vercel', url: 'https://vercel.com/laststance/a' }],
        websiteUrl: 'https://a.vercel.app/',
      }),
    ).toBe('https://a.vercel.app/')
  })

  test('has no website for a repository without either', () => {
    expect(findWebsiteUrl({ links: [], websiteUrl: null })).toBeNull()
  })
})

describe('findWebsiteLinks', () => {
  test('reads a type an agent wrote with a capital, which a page shows as Website too', () => {
    expect(
      findWebsiteLinks([{ type: 'Website', url: 'https://a.test/docs' }]),
    ).toEqual(['https://a.test/docs'])
  })

  test('skips what a page may not link to and goes on to the next one', () => {
    expect(
      findWebsiteLinks([
        { type: 'website', url: 'javascript:alert(1)' },
        { type: 'website', url: 'https://me@a.test' },
        { type: 'website', url: 'example.com' },
        { type: 'website', url: 'https://a.test' },
      ]),
    ).toEqual(['https://a.test/'])
  })
})

describe('findDeploymentUrl', () => {
  test('counts a repository as deployed that has a Website link only', () => {
    expect(
      findDeploymentUrl({
        links: [{ type: 'website', url: 'https://a.test/' }],
        websiteUrl: null,
      }),
    ).toBe('https://a.test/')
  })

  test('still opens the host first', () => {
    expect(
      findDeploymentUrl({
        links: [
          { type: 'website', url: 'https://a.test/' },
          { type: 'vercel', url: 'https://vercel.com/laststance/a' },
        ],
        websiteUrl: null,
      }),
    ).toBe('https://vercel.com/laststance/a')
  })
})
