import { extractAllText, parseSlateValue } from '@/lib/utils/slate-utils'
import { linksInputSchema } from '@/lib/validations/project-info'

import type { PortfolioRepository } from './model'
import { toWebsiteUrl } from './to-website-url'

/**
 * Turns a note and its links, as they are saved, into what a page shows.
 *
 * Called by {@link loadPortfolio}, and by {@link useRepositoryNote} for a note
 * that is being saved, so a save looks the same before and after a reload.
 *
 * @param memory - `note` is the JSON of the editor. `links` can also have the
 *   form from before the link types: one object of lists.
 * @returns The text of the note, and the links that can be opened. Each link
 *   is checked by itself, so one bad address does not hide the others.
 * @example
 * toShownMemory({
 *   note: '[{"type":"p","children":[{"text":"Ask about the license"}]}]',
 *   links: [{ type: 'vercel', url: 'https://a.vercel.app' }, { type: 'sentry', url: '' }],
 * })
 * // => { note: 'Ask about the license', links: [{ type: 'vercel', url: 'https://a.vercel.app/' }] }
 */
export function toShownMemory({
  note,
  links,
}: {
  note: string | null
  links: unknown
}): Pick<PortfolioRepository, 'note' | 'links'> {
  const entries = Array.isArray(links)
    ? links.map((link: unknown) => [link])
    : [links]
  return {
    note: extractAllText(parseSlateValue(note)).trim(),
    links: entries.flatMap((entry) => {
      const parsed = linksInputSchema.safeParse(entry)
      return (parsed.success ? parsed.data : []).flatMap(({ type, url }) => {
        const openableUrl = toWebsiteUrl(url)
        return openableUrl ? [{ type, url: openableUrl }] : []
      })
    }),
  }
}
