/**
 * Turns an address from GitHub or from a saved link into one a page may link to.
 *
 * GitHub stores the website of a repository as the owner typed it, so it can
 * be `javascript:…` or hold a password. Called by {@link loadPortfolio} for
 * the website and by {@link toShownMemory} for each link of a repository.
 *
 * @param address - What was typed, if anything.
 * @returns The address, or `null` unless it is `http` or `https` and holds no
 *   user name or password.
 * @example
 * toWebsiteUrl('https://example.com')         // => 'https://example.com/'
 * toWebsiteUrl('example.com')                 // => null
 * toWebsiteUrl('javascript:alert(1)')         // => null
 * toWebsiteUrl('https://me:pw@example.com')   // => null
 */
export function toWebsiteUrl(
  address: string | null | undefined,
): string | null {
  if (!address) return null
  const url = URL.parse(address.trim())
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null
  return url.username || url.password ? null : url.href
}
