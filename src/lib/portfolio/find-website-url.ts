import type { ProjectLink } from '@/lib/actions/project-info-core'

import type { PortfolioRepository } from './model'
import { toWebsiteUrl } from './to-website-url'

/** The link type whose first link is the website of a repository. */
export const WEBSITE_LINK_TYPE = 'website'

/**
 * Reads the address of a saved link of the type Website.
 *
 * The type is compared without regard to case: an AI agent may save any text
 * as a type, and a page shows `Website` for `website` and for `Website`.
 * Called by {@link findWebsiteLinks} and by the save of the Set Website dialog
 * ({@link replaceWebsiteLink}), so both mean the same link.
 *
 * @param link - A saved link.
 * @returns The address as {@link toWebsiteUrl} writes it, or `null` for a link
 *   of another type and for one that a page may not link to.
 * @example
 * readWebsiteLink({ type: 'website', url: 'https://a.test' }) // => 'https://a.test/'
 * readWebsiteLink({ type: 'vercel', url: 'https://a.test' })  // => null
 */
export function readWebsiteLink({ type, url }: ProjectLink): string | null {
  return type.trim().toLowerCase() === WEBSITE_LINK_TYPE
    ? toWebsiteUrl(url)
    : null
}

/**
 * Lists the addresses of the links of the type Website, in their order.
 *
 * The title of a card opens the first one. Called on the server for each card
 * of a board, and by {@link findWebsiteUrl}.
 *
 * @param links - The saved links of a repository.
 * @returns The addresses; empty without such a link.
 * @example
 * findWebsiteLinks([
 *   { type: 'vercel', url: 'https://vercel.com/a' },
 *   { type: 'website', url: 'https://a.test' },
 * ]) // => ['https://a.test/']
 */
export function findWebsiteLinks(links: readonly ProjectLink[]): string[] {
  return links.flatMap((link) => readWebsiteLink(link) ?? [])
}

/**
 * Tells whether two lists of websites are the same, in the same order.
 *
 * Called where a save has to know what the other side has: by the Set Website
 * dialog, by its write ({@link replaceWebsiteLink}) and after a save of the
 * note dialog.
 *
 * @param left - Addresses as {@link findWebsiteLinks} lists them.
 * @param right - The addresses to compare with.
 * @example
 * areSameWebsites(['https://a.test/'], ['https://a.test/']) // => true
 * areSameWebsites(['https://a.test/'], [])                  // => false
 */
export function areSameWebsites(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((website, index) => website === right[index])
  )
}

/**
 * Finds the website of a repository: its first link of the type Website, else
 * the website given on GitHub.
 *
 * Called by {@link findDeploymentUrl} and by the details of a repository. A
 * card of a board joins the same two values itself ({@link findTitleUrl}).
 *
 * @param repository - Its links and the website given on GitHub.
 * @returns The address, or `null` when it has no website.
 * @example
 * findWebsiteUrl({ links: [{ type: 'website', url: 'https://a.test/' }], websiteUrl: 'https://b.test/' })
 * // => 'https://a.test/'
 * findWebsiteUrl({ links: [], websiteUrl: 'https://b.test/' }) // => 'https://b.test/'
 */
export function findWebsiteUrl({
  links,
  websiteUrl,
}: Pick<PortfolioRepository, 'links' | 'websiteUrl'>): string | null {
  return findWebsiteLinks(links)[0] ?? toWebsiteUrl(websiteUrl)
}
