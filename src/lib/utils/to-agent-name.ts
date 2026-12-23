/** Longer names are cut: nobody reads further, and the page has to hold it. */
const AGENT_NAME_MAX_LENGTH = 100

/** Characters that draw nothing or turn the text around them. */
const INVISIBLE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

/**
 * The name an agent gave itself, made fit to show.
 *
 * Any program can register with any name of up to 1,024 characters. A
 * right-to-left mark in it could turn the words of GitBox around it, so those
 * characters go. Shown on the consent page and under Connected agents.
 *
 * @param registeredName - The name as Supabase Auth has it.
 * @returns The name on one line, cut after 100 characters, or
 *   "An agent without a name".
 * @example
 * toAgentName('Claude Code (gitbox)') // => 'Claude Code (gitbox)'
 * toAgentName(' \u202E ')             // => 'An agent without a name'
 */
export function toAgentName(registeredName: string | null | undefined): string {
  const name = (registeredName ?? '')
    .replace(INVISIBLE_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (name === '') return 'An agent without a name'
  // By character, so that an emoji at the edge is not cut in half
  const characters = [...name]
  return characters.length > AGENT_NAME_MAX_LENGTH
    ? `${characters.slice(0, AGENT_NAME_MAX_LENGTH).join('')}…`
    : name
}
