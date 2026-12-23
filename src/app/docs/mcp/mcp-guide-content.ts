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

import { REPOSITORY_UNCONFIRMED_MESSAGE } from '@/lib/constants/repository-identity'
import type { McpErrorCode } from '@/lib/mcp/errors'
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit/config'

/** One row of the guide: a name in code, and a sentence about it. */
export interface GuideRow {
  /** Tool, variable or answer, shown in the code font. */
  term: string
  /**
   * What it does, where its value comes from, or what to do about it. Text
   * between backticks is shown in the code font.
   */
  description: string
  /** Where to do what the sentence says. */
  link?: { label: string; href: string }
}

/** The `.env` lines of step 1. The values are placeholders to replace. */
export const ENV_LINES = `GITBOX_MCP_TOKEN=<output of openssl rand -hex 32>
GITBOX_MCP_OWNER_ID=<your user id>
GITBOX_MCP_GITHUB_TOKEN=<your GitHub token>`

/** Where the value of each variable comes from. */
export const ENV_VARIABLES: readonly GuideRow[] = [
  {
    term: 'GITBOX_MCP_TOKEN',
    description:
      'The output of `openssl rand -hex 32`. Keep it secret: whoever has it can read and change your boards.',
  },
  {
    term: 'GITBOX_MCP_OWNER_ID',
    description:
      'Your user id. Sign in to your GitBox once, then run `select id, email from auth.users;` in the SQL editor of Supabase Studio. Copy the id, not the email. A reset of the local database (`pnpm db:reset`, `pnpm e2e`, `pnpm e2e:parallel`) removes your user: sign in again and copy the new id.',
  },
  {
    term: 'GITBOX_MCP_GITHUB_TOKEN',
    description:
      'A fine-grained personal access token. GitBox confirms each repository with it. Choose as Resource owner the account or organization whose private repositories you want to add; public ones work with any token. The only permission it needs is Metadata, read-only. Create a new token when it expires.',
    link: {
      label: 'Create the token on GitHub',
      // GitHub fills the form from the address: name and permission
      href: 'https://github.com/settings/personal-access-tokens/new?name=GitBox+MCP+Server&metadata=read',
    },
  },
]

/** Step 2: one call that needs all three variables and lists the boards. */
export const CHECK_COMMAND = `curl -i -X POST http://localhost:3008/api/mcp \\
  -H "Authorization: Bearer <GITBOX_MCP_TOKEN>" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_boards","arguments":{}}}'`

/**
 * Step 3: registers the server in Claude Code.
 *
 * @see https://code.claude.com/docs/en/mcp
 */
export const CONNECT_COMMAND = `claude mcp add --transport http --scope user gitbox \\
  http://localhost:3008/api/mcp \\
  --header "Authorization: Bearer <GITBOX_MCP_TOKEN>"`

/**
 * Requests that work as written, in this order, on a new GitBox: the first
 * sign-in creates "First Board" with a column "Planning"
 * (`createFirstBoardIfNeeded`), and laststance/gitbox is public.
 */
export const EXAMPLE_REQUESTS = [
  'Add laststance/gitbox to First Board.',
  'Move laststance/gitbox to Planning.',
  'Save https://gitbox-laststance.vercel.app as a link of laststance/gitbox.',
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
      'Reads the note, links, comment and v1 plan of a repository, and where its card is.',
  },
  {
    term: 'list_v1_queue',
    description: 'Lists the repositories with a v1 plan, closest to v1 first.',
  },
]

/** Tools that write to the boards or to what is saved for a repository. */
export const WRITING_TOOLS: readonly GuideRow[] = [
  {
    term: 'add_repository_to_board',
    description: 'Checks a repository with GitHub and adds its card.',
  },
  {
    term: 'move_card',
    description: 'Moves a card to the end of a column, also on another board.',
  },
  {
    term: 'add_project_links',
    description: 'Adds links to a repository and keeps the ones it has.',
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
  unauthorized: 'UNAUTHORIZED',
  internal: 'INTERNAL',
  rateLimited: 'RATE_LIMITED',
} as const satisfies Record<string, McpErrorCode>

/** Answers of the check in step 2 that are not a list of boards. */
export const CHECK_PROBLEMS: readonly GuideRow[] = [
  {
    term: 'Failed to connect',
    description:
      'GitBox does not run at that address. Start it with `pnpm dev` and check the port.',
  },
  {
    term: `503 ${EXPLAINED_CODE.disabled}`,
    description:
      'A variable is missing. Set all three, then restart GitBox or deploy it again.',
  },
  {
    term: `401 ${EXPLAINED_CODE.unauthorized}`,
    description:
      'The token in the command is not the `GITBOX_MCP_TOKEN` of the server.',
  },
  {
    term: `${EXPLAINED_CODE.internal}: Failed to list boards`,
    description:
      '`GITBOX_MCP_OWNER_ID` is not an id. Copy the id, not the email.',
  },
  {
    term: '"boards": []',
    description:
      '`GITBOX_MCP_OWNER_ID` is not your current user id. Look it up again.',
  },
]

/** What an agent reports when a tool refuses. */
export const AGENT_PROBLEMS: readonly GuideRow[] = [
  {
    term: REPOSITORY_UNCONFIRMED_MESSAGE,
    description:
      'For one repository: check its spelling, and whether your GitHub token can read it. For every repository: the token has expired or was revoked, or GitHub does not answer.',
  },
  {
    term: EXPLAINED_CODE.rateLimited,
    description: `Wait a minute. An agent can add ${RATE_LIMIT_CONFIG.addReposToBoard.maxRequests} repositories, move ${RATE_LIMIT_CONFIG.boardCrud.maxRequests} cards and save ${RATE_LIMIT_CONFIG.projectInfo.maxRequests} changes to links and v1 plans a minute.`,
  },
]
