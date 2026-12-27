/**
 * Unit Tests: the note and the links of a repository as a page shows them
 *
 * @see src/lib/portfolio/to-shown-memory.ts
 */

import { describe, expect, test } from 'vitest'

import { toShownMemory } from '@/lib/portfolio/to-shown-memory'

describe('the note and the links a page shows', () => {
  test('the note is its text, one line for each paragraph', () => {
    expect(
      toShownMemory({
        note: '[{"type":"h2","children":[{"text":"Plan"}]},{"type":"p","children":[{"text":"Ask about "},{"text":"the license","bold":true}]}]',
        links: [],
      }).note,
    ).toBe('Plan\nAsk about the license')
  })

  test('a note from before the editor that looks like a list is plain text', () => {
    expect(toShownMemory({ note: '["todo"]', links: [] }).note).toBe('["todo"]')
  })

  test('without anything saved there is no note and no link', () => {
    expect(toShownMemory({ note: null, links: null })).toEqual({
      note: '',
      links: [],
    })
  })

  test('a link that cannot be opened hides no other', () => {
    expect(
      toShownMemory({
        note: null,
        links: [
          { type: 'sentry', url: '' },
          { type: 'my-service', url: 'javascript:alert(1)' },
          { type: 'vercel', url: 'https://gitbox.vercel.app' },
        ],
      }).links,
    ).toEqual([{ type: 'vercel', url: 'https://gitbox.vercel.app/' }])
  })

  test('links from before the link types are shown too', () => {
    expect(
      toShownMemory({
        note: null,
        links: {
          production: ['https://gitbox.dev'],
          tracking: [],
          supabase: ['https://supabase.com/dashboard'],
        },
      }).links,
    ).toEqual([
      { type: 'production', url: 'https://gitbox.dev/' },
      { type: 'supabase', url: 'https://supabase.com/dashboard' },
    ])
  })
})
