/**
 * Website Link Core Logic
 *
 * Sets which address the title of a repository's card opens. The address is a
 * saved link of the type Website, so the note dialog shows and edits the same
 * one, and it stays with the repository when the card goes.
 *
 * NOT a 'use server' module: `project-info.ts` calls it for the signed-in
 * user.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import {
  areSameWebsites,
  findWebsiteLinks,
  readWebsiteLink,
  WEBSITE_LINK_TYPE,
} from '@/lib/portfolio/find-website-url'
import type { Database } from '@/lib/supabase/types'
import { replaceFirst } from '@/lib/utils/replace-first'
import { websiteSchema } from '@/lib/validations/project-info'

import { toWebsiteLinks } from './mappers'
import {
  changeRepositoryMemory,
  normalizeLinks,
  type ProjectLink,
} from './project-info-core'
import { ActionUserError } from './types'

/** What the dialog says when the saved website is not the one it showed. */
export const WEBSITE_CHANGED_MESSAGE =
  'The website was changed elsewhere. Nothing was saved.'

/**
 * Puts a website in place of the first one a dialog showed.
 *
 * Only the first link of the type Website is replaced or removed: it is the
 * one the title opens and the dialog shows. The others stay, so nothing goes
 * that the user did not see.
 *
 * All of them are compared, not only the first. After a removal the next one
 * is the first, and a second try of a removal whose answer was lost would take
 * that one too. Called by {@link setWebsiteCore}, which can ask it again after
 * another write came first.
 *
 * @param links - The saved links.
 * @param shownWebsites - The saved websites the dialog knew, the first one first.
 * @param website - The new one, `null` to remove the first.
 * @returns
 * - The links to save
 * - `unchanged` when the websites are what the save would make them: nothing
 *   was changed, or a save without an answer was stored
 * - `changed elsewhere` when they are neither that nor what the dialog knew
 * @example
 * replaceWebsiteLink([{ type: 'vercel', url: 'https://vercel.com/a' }], [], 'https://a.test/')
 * // => [{ type: 'vercel', url: 'https://vercel.com/a' }, { type: 'website', url: 'https://a.test/' }]
 * replaceWebsiteLink([{ type: 'website', url: 'https://a.test' }], ['https://a.test/'], null) // => []
 */
export function replaceWebsiteLink(
  links: readonly ProjectLink[],
  shownWebsites: readonly string[],
  website: string | null,
): ProjectLink[] | 'unchanged' | 'changed elsewhere' {
  const savedWebsites = findWebsiteLinks(links)
  if (areSameWebsites(savedWebsites, replaceFirst(shownWebsites, website))) {
    return 'unchanged'
  }
  if (!areSameWebsites(savedWebsites, shownWebsites)) return 'changed elsewhere'

  const position = links.findIndex((link) => readWebsiteLink(link) !== null)
  if (website === null) return links.filter((_, index) => index !== position)
  // None yet: at the end, as "Add URL" of the note dialog does
  const websiteLink = { type: WEBSITE_LINK_TYPE, url: website }
  return position === -1
    ? [...links, websiteLink]
    : links.with(position, websiteLink)
}

/**
 * Saves the website of a card's repository.
 *
 * Called by the Server Action `setWebsite`. It writes through
 * {@link changeRepositoryMemory}, so a note, another link or a v1 plan that is
 * saved meanwhile stays.
 *
 * @param supabase - Client of the signed-in user.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param shownWebsites - The saved websites the dialog knew, as the browser sent them.
 * @param website - What the user typed, as the browser sent it. Empty removes it.
 * @returns The addresses of the links of the type Website as stored now.
 * @throws {@link ActionUserError} for an address that cannot be saved, with
 *   `WEBSITE_CHANGED` when other websites are saved than the dialog knew, and
 *   without a code when other writes kept coming first; a plain `Error` for a
 *   database failure.
 * @example
 * await setWebsiteCore(supabase, claims.sub, 'card-1', [], 'https://a.test') // => ['https://a.test/']
 */
export async function setWebsiteCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  shownWebsites: string[],
  website: string,
): Promise<string[]> {
  // A signed-in browser can send anything. The first is only compared
  const shown = z.array(z.string()).parse(shownWebsites)
  const typed = websiteSchema.safeParse(website)
  if (!typed.success) {
    throw new ActionUserError(
      typed.error.issues[0]?.message ?? 'Invalid URL format',
    )
  }

  const result = await changeRepositoryMemory({
    supabase,
    ownerId,
    cardId,
    change: (memory) => {
      const links = replaceWebsiteLink(
        normalizeLinks(memory?.links),
        shown,
        typed.data,
      )
      if (links === 'changed elsewhere') {
        throw new ActionUserError(WEBSITE_CHANGED_MESSAGE, 'WEBSITE_CHANGED')
      }
      return links === 'unchanged'
        ? null
        : // Plain literals so `links` satisfies the `Json` column type
          { links: links.map(({ type, url }) => ({ type, url })) }
    },
  })
  if (result.outcome === 'conflict') {
    throw new ActionUserError('The website was not saved. Try again.')
  }
  return toWebsiteLinks(result.memory)
}
