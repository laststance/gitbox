/**
 * Puts an item in place of the first one of a list, or takes the first one away.
 *
 * What a save of the Set Website dialog makes of the saved websites. The
 * dialog asks it to recognize a save whose answer was lost, and the server to
 * recognize the second try of one ({@link replaceWebsiteLink}), so both mean
 * the same list.
 *
 * @param items - The list before. It stays as it is.
 * @param first - The new first item, `null` to take the first one away.
 * @returns The list after.
 * @example
 * replaceFirst(['a', 'b'], 'c')  // => ['c', 'b']
 * replaceFirst(['a', 'b'], null) // => ['b']
 * replaceFirst([], 'c')          // => ['c']
 */
export function replaceFirst<Item>(
  items: readonly Item[],
  first: Item | null,
): Item[] {
  const others = items.slice(1)
  return first === null ? others : [first, ...others]
}
