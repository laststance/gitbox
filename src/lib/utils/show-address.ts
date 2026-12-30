/**
 * Writes the address of a link as short as it can be read.
 *
 * Without `https://`, and without the slash when nothing follows it. `http://`
 * stays, because it says something. Used by the tooltip of a card's title and
 * by the Set Website dialog.
 *
 * @param address - An `http` or `https` address, as {@link toWebsiteUrl} writes it.
 * @returns The text to show.
 * @example
 * showAddress('https://pandabrew.laststance.io/')     // => 'pandabrew.laststance.io'
 * showAddress('https://github.com/laststance/gitbox') // => 'github.com/laststance/gitbox'
 * showAddress('http://a.test/docs/')                  // => 'http://a.test/docs/'
 */
export function showAddress(address: string): string {
  return address
    .replace(/^(https?:\/\/[^/?#]+)\/$/, '$1')
    .replace(/^https:\/\//, '')
}
