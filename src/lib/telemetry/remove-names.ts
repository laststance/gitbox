/**
 * Takes the names of repositories out of what this app reports about itself.
 *
 * `/inbox`, `/focus` and `/cockpit` keep the search text and the open
 * repository in the address, the server asks GitHub for
 * `/repos/<owner>/<name>`, and a button is called `Details of <owner>/<name>`.
 * Sentry and Vercel Web Analytics get those, and the repository can be a
 * private one.
 */

/** Everything in a text that can belong to one address: a browser encodes the rest. */
const ADDRESS_CHARACTERS = /[^\s"<>]+/g

/** The part of an address that names a repository on GitHub. */
const GITHUB_REPOSITORY = /(\/repos|\/\/(?:www\.)?github\.com)\/[^/]+\/[^/]+/

/** How Sentry writes down a pressed element: `button[aria-label="Details of …"]`. */
const ELEMENT_LABEL = /\[(aria-label|title|alt|name)="(?:[\s\S]*?"\]|[\s\S]*$)/g

/**
 * Cuts the query and the hash of every address in a text, the names of a
 * GitHub repository out of its path, and the label of a described element.
 *
 * The whole query goes, not `q` and `repo` alone: a parameter that a page
 * gets later is covered, and so is an address inside another one
 * (`/login?next=/cockpit?repo=…`).
 *
 * Called by {@link removeNamesDeep} and {@link WebAnalytics}.
 *
 * @param text - An address, or a text that may hold some.
 * @returns The text with these parts cut; the rest is unchanged.
 * @example
 * removeNames('/cockpit?repo=laststance%2Fgitbox') // => '/cockpit'
 * removeNames('GET https://api.github.com/repos/laststance/gitbox/issues?page=2')
 * // => 'GET https://api.github.com/repos/[owner]/[repo]/issues'
 * removeNames('button.peer[aria-label="Details of laststance/gitbox"]')
 * // => 'button.peer[aria-label]'
 * removeNames('Is it saved?') // => 'Is it saved?'
 */
export function removeNames(text: string): string {
  const withoutLabels = text.replace(ELEMENT_LABEL, '[$1]')
  return withoutLabels.replace(ADDRESS_CHARACTERS, (word) => {
    const queryStart = word.search(/[?#]/)
    const beforeQuery = queryStart === -1 ? word : word.slice(0, queryStart)
    // No slash in front of the `?`: a word of a sentence, not an address
    if (!beforeQuery.includes('/')) return word
    return beforeQuery.replace(GITHUB_REPOSITORY, '$1/[owner]/[repo]')
  })
}

/**
 * Runs {@link removeNames} over every string inside a value, in place.
 *
 * In place, because Sentry hands over the object it is about to send and
 * takes no other one back. So the value has to be a copy without cycles, as
 * Sentry makes one: a breadcrumb of `console.log` holds the objects of the app
 * until then.
 *
 * Called by {@link removeNamesIntegration}, {@link replayWithoutNames} and
 * the route of the CSP reports.
 *
 * @param value - Anything that is sent as JSON.
 * @returns The same object, or the cut text for a string.
 * @example
 * removeNamesDeep({ request: { url: '/inbox?q=secret' } })
 * // => { request: { url: '/inbox' } }
 */
export function removeNamesDeep<T>(value: T): T {
  if (typeof value === 'string') return removeNames(value) as T
  // A compressed replay, whose events were cleaned one by one
  if (ArrayBuffer.isView(value)) return value
  if (typeof value === 'object' && value !== null) {
    const fields = value as Record<string, unknown>
    for (const [key, field] of Object.entries(fields)) {
      const cleaned = removeNamesDeep(field)
      if (cleaned !== field) fields[key] = cleaned
    }
  }
  return value
}
