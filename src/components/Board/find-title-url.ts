import { toWebsiteUrl } from '@/lib/portfolio/to-website-url'

/**
 * Reads the website GitHub has for a repository from its card.
 *
 * `meta` is opaque in the store ({@link RepoCardForRedux}), and a card from
 * before the website was stored has none until it is refreshed. Called by
 * {@link findTitleUrl} and for the Set Website dialog.
 *
 * @param meta - `meta` of the card.
 * @returns The address, or `null` when the card has none.
 * @example
 * readStoredHomepage({ stars: 1, homepage: 'https://a.test/' }) // => 'https://a.test/'
 * readStoredHomepage({ stars: 1 })                              // => null
 */
export function readStoredHomepage(meta: unknown): string | null {
  if (typeof meta !== 'object' || meta === null || !('homepage' in meta)) {
    return null
  }
  return typeof meta.homepage === 'string' ? toWebsiteUrl(meta.homepage) : null
}

/** What of a card says where its title leads. */
interface TitleSources {
  repoOwner: string
  repoName: string
  /** `meta` of the card: it holds the website given on GitHub. */
  meta: unknown
  /** The saved links of the type Website ({@link findWebsiteLinks}). */
  websiteLinks: readonly string[] | undefined
}

/**
 * Finds where the title of a card leads: the first saved link of the type
 * Website, else the website given on GitHub, else the GitHub page.
 *
 * So every title is a link. The two addresses are kept apart in the browser
 * and joined here, so a change of either one shows at once. Called by
 * {@link ColumnCards} for each card.
 *
 * @param sources - See {@link TitleSources}.
 * @returns The address the title opens.
 * @example
 * findTitleUrl({ repoOwner: 'laststance', repoName: 'pandabrew', meta: {}, websiteLinks: ['https://pandabrew.laststance.io/'] })
 * // => 'https://pandabrew.laststance.io/'
 * findTitleUrl({ repoOwner: 'laststance', repoName: 'backup', meta: {}, websiteLinks: [] })
 * // => 'https://github.com/laststance/backup'
 */
export function findTitleUrl({
  repoOwner,
  repoName,
  meta,
  websiteLinks,
}: TitleSources): string {
  return (
    websiteLinks?.[0] ??
    readStoredHomepage(meta) ??
    `https://github.com/${repoOwner}/${repoName}`
  )
}
