import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'

/**
 * Whether `?repo=` of an address means this repository or this card.
 *
 * GitHub does not tell upper from lower case in a name, so neither does this.
 * Called by {@link RepositoryInbox} and {@link FocusBoard} with the name
 * GitHub uses now, and by {@link ProjectCockpit} also with the one of the
 * card, which keeps the old name after a rename.
 *
 * @param named - A repository, or a card.
 * @param fullName - `owner/name` as the address holds it.
 * @returns Whether it has this name.
 * @example
 * isNamed({ owner: 'laststance', name: 'gitbox' }, 'Laststance/GitBox') // => true
 */
export function isNamed(
  { owner, name }: { owner: string; name: string },
  fullName: string,
): boolean {
  return toRepoIdentifier(owner, name) === fullName.toLowerCase()
}
