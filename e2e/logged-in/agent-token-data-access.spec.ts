/**
 * Agent Token Data Access E2E Tests
 *
 * What the database gives an AI agent that a user approved and that sends its
 * token to the REST API, past the MCP server. The token is the user's own but
 * for the claim `client_id`, so every other policy lets it through: only
 * `<table>_refuses_oauth_clients` keeps the rows shut. No page test would
 * notice when one of them is missing, because the app never sends such a token.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import { mintAgentToken } from '../helpers/agent-token'
import {
  BOARD_IDS,
  TEST_USER_ID,
  WORK_PROJECTS_STATUS_IDS,
  createAuthenticatedSupabaseClient,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
  listRestRelations,
} from '../helpers/db-query'

/**
 * Everything the REST API exposes. The view reads `projectinfo` with the
 * caller's rights. A table that is added needs its own
 * `<table>_refuses_oauth_clients` policy and a line in this spec.
 */
const EXPOSED_RELATIONS = [
  'board',
  'projectinfo',
  'repocard',
  'repository_portfolio',
  'saved_repository_mark',
  'statuslist',
  'user_link_presets',
  'user_settings',
] as const

/** Ids and names of the rows this spec writes; the clean-up goes by them. */
const SPEC_BOARD_ID = '00000000-0000-0000-0000-0000000001a1'
const SPEC_COLUMN_ID = '00000000-0000-0000-0000-0000000002a1'
const SPEC_CARD_ID = '00000000-0000-0000-0000-0000000003a1'
const SPEC_PRESET_ID = '00000000-0000-0000-0000-0000000005a1'
const SPEC_RPC_BOARD_NAME = 'Agent token: board of a function'

/** The rows of the seed do not cover this view and these tables. */
const UNPLACED_MEMORY = {
  user_id: TEST_USER_ID,
  repo_owner: 'laststance',
  repo_name: 'agent-token-probe',
  note: 'saved for a repository on no board',
} as const
const SPEC_PRESET = {
  id: SPEC_PRESET_ID,
  user_id: TEST_USER_ID,
  value: 'agent-token-probe',
  label: 'Agent token',
} as const
const SPEC_PORTFOLIO_ROW = {
  user_id: TEST_USER_ID,
  github_repo_id: 37600003,
} as const

/** A policy refused the row. */
const REFUSED_BY_POLICY = '42501'

/**
 * One row for each table that the test user may write, and the error codes an
 * agent and the browser of that user are answered. A card asks for its board
 * before any policy is asked about the card, and to an agent that board does
 * not exist (23503). The settings row of the seed is there already, so the
 * browser gets past the policy and meets the primary key (23505).
 */
const WRITES = [
  {
    table: 'board',
    row: {
      id: SPEC_BOARD_ID,
      user_id: TEST_USER_ID,
      name: 'Agent token: board',
    },
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: null,
  },
  {
    table: 'statuslist',
    row: {
      id: SPEC_COLUMN_ID,
      board_id: BOARD_IDS.workProjects,
      name: 'Agent token: column',
      color: '#111111',
      order: 9,
      grid_row: 1,
      grid_col: 0,
    },
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: null,
  },
  {
    table: 'repocard',
    row: {
      id: SPEC_CARD_ID,
      board_id: BOARD_IDS.workProjects,
      status_id: WORK_PROJECTS_STATUS_IDS.backlog,
      repo_owner: 'laststance',
      repo_name: 'agent-token-probe',
      order: 9,
      meta: {},
    },
    agentErrorCode: '23503',
    browserErrorCode: null,
  },
  {
    // Written after its card: a user saves memory for a repository they placed
    table: 'projectinfo',
    row: UNPLACED_MEMORY,
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: null,
  },
  {
    table: 'user_link_presets',
    row: SPEC_PRESET,
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: null,
  },
  {
    table: 'repository_portfolio',
    row: SPEC_PORTFOLIO_ROW,
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: null,
  },
  {
    table: 'user_settings',
    row: { user_id: TEST_USER_ID, boards_page_title: 'Agent token' },
    agentErrorCode: REFUSED_BY_POLICY,
    browserErrorCode: '23505',
  },
] as const

/** The client of an agent that works for the test user. */
function createAgentSupabaseClient() {
  return createAuthenticatedSupabaseClient(mintAgentToken(TEST_USER_ID))
}

/** Take away what this spec writes, also after an interrupted run. */
async function removeSpecRows(): Promise<void> {
  const serviceRole = createServiceRoleSupabaseClient()
  const deletions = await Promise.all([
    serviceRole
      .from('projectinfo')
      .delete()
      .eq('user_id', TEST_USER_ID)
      .eq('repo_key', 'laststance/agent-token-probe'),
    serviceRole.from('repocard').delete().eq('id', SPEC_CARD_ID),
    serviceRole.from('statuslist').delete().eq('id', SPEC_COLUMN_ID),
    serviceRole.from('user_link_presets').delete().eq('id', SPEC_PRESET_ID),
    serviceRole
      .from('repository_portfolio')
      .delete()
      .eq('github_repo_id', SPEC_PORTFOLIO_ROW.github_repo_id),
    serviceRole.from('board').delete().eq('id', SPEC_BOARD_ID),
    serviceRole.from('board').delete().eq('name', SPEC_RPC_BOARD_NAME),
  ])
  for (const { error } of deletions) {
    if (error) throw new Error(`removeSpecRows failed: ${error.message}`)
  }
}

test.describe('Agent token data access', () => {
  test.beforeEach(removeSpecRows)
  test.afterEach(removeSpecRows)

  // Value: protects=a new table is not open to agents by oversight;
  //   fails_when=a relation is exposed that this spec does not know;
  //   why_new=nothing else lists the tables; seam=none; no_claim=what a
  //   policy says, which the next tests check
  test('every table and view of the REST API is one this spec checks', async () => {
    expect(await listRestRelations()).toEqual([...EXPOSED_RELATIONS])
  })

  // Value: protects=an agent reads no row past the MCP server;
  //   fails_when=a table lacks its restrictive policy; why_new=no such token
  //   existed before; seam=none; no_claim=that the token of a real agent
  //   carries client_id (minted here)
  test('an agent reads no row, where the same user in a browser reads theirs', async () => {
    // Arrange: with these three rows the test user has one in every relation
    const serviceRole = createServiceRoleSupabaseClient()
    const memory = await serviceRole.from('projectinfo').insert(UNPLACED_MEMORY)
    const preset = await serviceRole
      .from('user_link_presets')
      .insert(SPEC_PRESET)
    const portfolio = await serviceRole
      .from('repository_portfolio')
      .insert(SPEC_PORTFOLIO_ROW)
    expect(memory.error).toBeNull()
    expect(preset.error).toBeNull()
    expect(portfolio.error).toBeNull()

    for (const relation of EXPOSED_RELATIONS) {
      // Act
      const inBrowser = await createTestUserSupabaseClient()
        .from(relation)
        .select('*')
      const asAgent = await createAgentSupabaseClient()
        .from(relation)
        .select('*')

      // Assert
      expect(inBrowser.error, relation).toBeNull()
      expect(inBrowser.data?.length, relation).toBeGreaterThan(0)
      expect(asAgent.error, relation).toBeNull()
      expect(asAgent.data, relation).toEqual([])
    }
  })

  test('an agent inserts no row, where the same user in a browser may', async () => {
    for (const { table, row, agentErrorCode, browserErrorCode } of WRITES) {
      // Act
      const asAgent = await createAgentSupabaseClient().from(table).insert(row)
      const inBrowser = await createTestUserSupabaseClient()
        .from(table)
        .insert(row)

      // Assert
      expect(asAgent.error?.code, table).toBe(agentErrorCode)
      expect(inBrowser.error?.code ?? null, table).toBe(browserErrorCode)
    }
  })

  test('an agent changes and deletes nothing', async () => {
    // Arrange: a board of its own, so that a policy that fails costs no row of
    // the seed
    const serviceRole = createServiceRoleSupabaseClient()
    const board = await serviceRole.from('board').insert({
      id: SPEC_BOARD_ID,
      user_id: TEST_USER_ID,
      name: 'Agent token: board',
    })
    expect(board.error).toBeNull()

    // Act
    const agent = createAgentSupabaseClient()
    const renamed = await agent
      .from('board')
      .update({ name: 'Renamed by an agent' })
      .eq('id', SPEC_BOARD_ID)
      .select('id')
    const deleted = await agent
      .from('board')
      .delete()
      .eq('id', SPEC_BOARD_ID)
      .select('id')

    // Assert: both matched no row, and the board is as it was
    expect(renamed.data).toEqual([])
    expect(deleted.data).toEqual([])
    const { data: stored } = await serviceRole
      .from('board')
      .select('name')
      .eq('id', SPEC_BOARD_ID)
      .single()
    expect(stored).toEqual({ name: 'Agent token: board' })
  })

  test('an agent cannot create a board through a database function', async () => {
    // Act
    const created = await createAgentSupabaseClient().rpc(
      'create_board_with_status_lists',
      {
        p_name: SPEC_RPC_BOARD_NAME,
        p_columns: [{ name: 'Only column', color: '#111111' }],
      },
    )

    // Assert
    expect(created.data).toBeNull()
    expect(created.error?.code).toBe(REFUSED_BY_POLICY)
  })

  test("an agent cannot change the settings of its user's board through a database function", async () => {
    // Arrange
    const serviceRole = createServiceRoleSupabaseClient()
    const seeded = await serviceRole.from('board').insert({
      id: SPEC_BOARD_ID,
      user_id: TEST_USER_ID,
      name: 'Agent token: board',
      settings: { showSubtitle: true },
    })
    expect(seeded.error).toBeNull()

    // Act
    const merged = await createAgentSupabaseClient().rpc(
      'merge_board_settings',
      { p_board_id: SPEC_BOARD_ID, p_patch: { showSubtitle: false } },
    )

    // Assert: the function found no board the agent may change
    expect(merged.data).toBeNull()
    expect(merged.error?.code).toBe('P0002')
    const { data: stored } = await serviceRole
      .from('board')
      .select('settings')
      .eq('id', SPEC_BOARD_ID)
      .single()
    expect(stored).toEqual({ settings: { showSubtitle: true } })
  })
})
