import { toWebsiteUrl } from '@/lib/portfolio/to-website-url'

/**
 * Longest website a card stores. The table holds 8,192 bytes of `meta`, and
 * the longest description and topics need about 2,100 of them.
 */
export const HOMEPAGE_MAX_LENGTH = 2048

/**
 * Turns the website GitHub has for a repository into what its card stores.
 *
 * GitHub keeps it as the owner typed it: empty, without `https://`, or
 * `javascript:…`. Called for a card that is added and for one that is
 * refreshed, with GitHub's answer and never with what a browser sent.
 *
 * @param homepage - `homepage` of GitHub's answer.
 * @returns The address as {@link toWebsiteUrl} writes it, or `undefined` when
 *   a card may not link to it or it is too long.
 * @example
 * toStoredHomepage('https://pandabrew.laststance.io') // => 'https://pandabrew.laststance.io/'
 * toStoredHomepage('')                                // => undefined
 */
export function toStoredHomepage(homepage: unknown): string | undefined {
  if (typeof homepage !== 'string') return undefined
  const address = toWebsiteUrl(homepage)
  return address !== null && address.length <= HOMEPAGE_MAX_LENGTH
    ? address
    : undefined
}
