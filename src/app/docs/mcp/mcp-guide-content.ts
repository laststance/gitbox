/**
 * What the MCP Server guide (`/docs/mcp`) says about the MCP server: its
 * tools, the commands to copy and the answers a reader may get.
 *
 * Kept apart from the page so that each fact sits next to its source.
 * `src/tests/unit/app/docs/mcp-guide.test.tsx` holds the tool names equal to
 * the registered ones; the error codes, the limits and the message of an
 * unconfirmed repository are taken from the code that answers them. The
 * sentences are kept by hand.
 */

import { AGENT_REQUEST_GONE_MESSAGE } from '@/lib/constants/agent-connections'
import { REPOSITORY_UNCONFIRMED_MESSAGE } from '@/lib/constants/repository-identity'
import type { McpErrorCode } from '@/lib/mcp/errors'
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit/config'

/** One row of the guide: a name in code, and a sentence about it. */
export interface GuideRow {
  /** Tool, setting or answer, shown in the code font. */
  term: string
  /**
   * What it does, where its value comes from, or what to do about it. Text
   * between backticks is shown in the code font.
   */
  description: string
  /** Where to do what the sentence says. */
  link?: { label: string; href: string }
}

/**
 * Registers the server in Claude Code. It needs no token: Claude Code asks
 * for the sign-in itself.
 *
 * @see https://code.claude.com/docs/en/mcp
 */
export const CONNECT_COMMAND = `claude mcp add --transport http --scope user gitbox \\
  https://gitbox-laststance.vercel.app/api/mcp`

/** Opens the browser for the sign-in and waits for the answer. */
export const SIGN_IN_COMMAND = 'claude mcp login gitbox'

/** The address alone, for an agent that is not Claude Code. */
export const SERVER_ADDRESS = 'https://gitbox-laststance.vercel.app/api/mcp'

/** What a GitBox of one's own needs before an agent can sign in to it. */
export const OWN_SERVER_STEPS: readonly GuideRow[] = [
  {
    term: 'OAuth Server',
    description:
      'Agents sign in through Supabase Auth, version 2.198.0 or newer. The local Supabase of `pnpm db:start` is set up for it. For a hosted project, open Authentication > OAuth Server in the Supabase dashboard, switch it on, set the authorization path to `/oauth/consent` and allow dynamic client registration.',
  },
  {
    term: 'GITBOX_MCP_GITHUB_TOKEN',
    description:
      'A fine-grained personal access token with Repository access set to Public repositories. GitBox confirms with it that a repository exists. Put it in `.env` and restart GitBox, or set it at your host and deploy again. Create a new token when it expires.',
    link: {
      label: 'Create the token on GitHub',
      href: 'https://github.com/settings/personal-access-tokens/new?name=GitBox+MCP+Server',
    },
  },
  {
    term: 'Address',
    description:
      'Use the address of your GitBox in the command, for example `http://localhost:3008/api/mcp`.',
  },
]

/**
 * Requests that work as written, in this order, for a new user: the first
 * sign-in creates "First Board" with a column "Planning"
 * (`createFirstBoardIfNeeded`), and laststance/gitbox is public.
 */
export const EXAMPLE_REQUESTS = [
  'Add laststance/gitbox to First Board.',
  'Move laststance/gitbox to Planning.',
  'Save https://gitbox-laststance.vercel.app as a link of laststance/gitbox.',
  'Add to the note of laststance/gitbox where to start next time.',
  'What is saved for laststance/gitbox?',
  'Draft a v1 plan for laststance/gitbox.',
  'Which repository is closest to v1?',
] as const

/** Tools that change nothing. */
export const READING_TOOLS: readonly GuideRow[] = [
  { term: 'list_boards', description: 'Lists your boards.' },
  { term: 'list_columns', description: 'Lists the columns of a board.' },
  {
    term: 'list_repo_placements',
    description: 'Says which board each repository is on.',
  },
  {
    term: 'list_link_presets',
    description: 'Lists the link types, yours included.',
  },
  {
    term: 'get_project_info',
    description:
      'Reads the note, links, comment and v1 plan of a repository, and where its card is on each board.',
  },
  {
    term: 'list_v1_queue',
    description:
      'Lists the repositories with a v1 plan, closest to v1 first, each once with its cards.',
  },
]

/** Tools that write to the boards or to what is saved for a repository. */
export const WRITING_TOOLS: readonly GuideRow[] = [
  {
    term: 'add_repository_to_board',
    description:
      'Checks a public repository with GitHub and adds its card. One that is on another board is skipped, unless you allow repositories on several boards in the settings.',
  },
  {
    term: 'move_card',
    description:
      'Moves a card to the end of a column, also on another board. `from_board` names the card of a repository on several boards.',
  },
  {
    term: 'add_project_links',
    description:
      'Adds links to a repository and keeps the ones it has. The title of its card opens the first link of the type `website`.',
  },
  {
    term: 'append_project_note',
    description:
      'Adds text to the end of the note of a repository. It cannot change or delete what the note holds.',
  },
  {
    term: 'set_v1_definition',
    description:
      'Writes or clears the draft of a v1 plan. It cannot change an approved plan.',
  },
  {
    term: 'check_v1_step',
    description: 'Ticks or unticks a step of an approved plan.',
  },
  {
    term: 'mark_v1_done',
    description: 'Marks a repository v1 done when no step is left.',
  },
]

/** Error codes the guide explains. A code that is renamed fails the typecheck. */
const EXPLAINED_CODE = {
  disabled: 'MCP_DISABLED',
  rateLimited: 'RATE_LIMITED',
} as const satisfies Record<string, McpErrorCode>

/** What a reader or their agent meets when something is in the way. */
export const PROBLEMS: readonly GuideRow[] = [
  {
    term: AGENT_REQUEST_GONE_MESSAGE,
    description:
      'The request was used, has expired, or was opened with another GitBox account first. Sign in from your agent again.',
  },
  {
    term: 'Needs authentication',
    description:
      'Your agent is not signed in, or you disconnected it. Sign in from your agent again.',
  },
  {
    term: REPOSITORY_UNCONFIRMED_MESSAGE,
    description:
      'Check the spelling. An agent adds public repositories only: add a private one in GitBox, and your agent can work on its card from then on.',
  },
  {
    term: EXPLAINED_CODE.rateLimited,
    description: `Wait a minute. Your agents can make ${RATE_LIMIT_CONFIG.mcpCall.maxRequests} calls a minute together. Of these, ${RATE_LIMIT_CONFIG.addReposToBoard.maxRequests} may add a repository, ${RATE_LIMIT_CONFIG.boardCrud.maxRequests} may move a card and ${RATE_LIMIT_CONFIG.projectInfo.maxRequests} may change notes, links and v1 plans.`,
  },
  {
    term: `503 ${EXPLAINED_CODE.disabled}`,
    description:
      'Only on a GitBox of your own: `GITBOX_MCP_GITHUB_TOKEN` is not set.',
  },
]
