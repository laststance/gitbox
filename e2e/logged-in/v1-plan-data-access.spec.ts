/**
 * V1 Plan Data Access E2E Tests
 *
 * What the database itself does with the v1 plan of a repository (one
 * sentence, at most three steps, two links and two dates on `projectinfo`),
 * asked directly through the REST API the way any signed-in browser can,
 * without the server actions or the MCP tools in front of it.
 *
 * The table refuses a bad plan whoever writes it. A check that is dropped or
 * loosened shows here: the app only ever sends plans its schemas accepted, so
 * no page test would notice.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import {
  CARD_IDS,
  TEST_USER_ID,
  createAnonSupabaseClient,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
} from '../helpers/db-query'

/** The repository of card 5 of the test user: no project info in the seed. */
const USE_APP_STATE = {
  repo_owner: 'laststance',
  repo_name: 'use-app-state',
} as const

/** A CI run, as a plan without steps links one. */
const CI_RUN_URL =
  'https://github.com/laststance/use-app-state/actions/runs/1234567890'

/** Take away the project info this spec writes. seed.sql gives card 5 none. */
async function removePlanOfUseAppState(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', 'laststance/use-app-state')
  if (error) {
    throw new Error(`removePlanOfUseAppState failed: ${error.message}`)
  }
}

/**
 * The plan of laststance/use-app-state the way the board reads it: embedded
 * on the card.
 * @returns The v1 columns, or `null` when nothing is saved for the repository.
 */
async function readPlanThroughTheCard(): Promise<unknown> {
  const { data, error } = await createTestUserSupabaseClient()
    .from('repocard')
    .select(
      'projectinfo(v1_definition, v1_steps, v1_proof_url, v1_release_url, v1_approved_at, v1_done_at)',
    )
    .eq('id', CARD_IDS.card5)
    .single()
  if (error) {
    throw new Error(`readPlanThroughTheCard failed: ${error.message}`)
  }
  return data.projectinfo
}

test.describe('V1 plan data access', () => {
  // Before as well as after: a row left by an interrupted run would make the
  // first insert fail (one project info row per user and repository)
  test.beforeEach(removePlanOfUseAppState)
  test.afterEach(removePlanOfUseAppState)

  test('stores a draft at the limits, and the card of the repository reads it', async () => {
    // Arrange: 280 characters of definition and three steps, one of them of
    // 120 characters
    const definition = `${'d'.repeat(279)}.`
    const longestStep = 's'.repeat(120)

    // Act
    const stored = await createTestUserSupabaseClient()
      .from('projectinfo')
      .insert({
        ...USE_APP_STATE,
        v1_definition: definition,
        v1_steps: [
          { text: longestStep, done: false },
          { text: 'README.md shows the install command', done: false },
          { text: 'CI builds and tests the default branch', done: false },
        ],
      })

    // Assert
    expect(stored.error).toBeNull()
    expect(await readPlanThroughTheCard()).toEqual({
      v1_definition: definition,
      v1_steps: [
        { text: longestStep, done: false },
        { text: 'README.md shows the install command', done: false },
        { text: 'CI builds and tests the default branch', done: false },
      ],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  test('stores a plan without steps that links its CI run', async () => {
    // Act
    const stored = await createTestUserSupabaseClient()
      .from('projectinfo')
      .insert({
        ...USE_APP_STATE,
        v1_definition: 'A React app keeps its state in the URL.',
        v1_proof_url: CI_RUN_URL,
      })

    // Assert: a plan that sends no steps gets the empty list
    expect(stored.error).toBeNull()
    expect(await readPlanThroughTheCard()).toEqual({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [],
      v1_proof_url:
        'https://github.com/laststance/use-app-state/actions/runs/1234567890',
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  test('stores a done plan with its closing release', async () => {
    // Act
    const stored = await createTestUserSupabaseClient()
      .from('projectinfo')
      .insert({
        ...USE_APP_STATE,
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md shows the install command', done: true }],
        v1_release_url:
          'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
        v1_approved_at: '2026-12-26T09:00:00+00:00',
        v1_done_at: '2026-12-28T09:00:00+00:00',
      })

    // Assert
    expect(stored.error).toBeNull()
    expect(await readPlanThroughTheCard()).toEqual({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'README.md shows the install command', done: true }],
      v1_proof_url: null,
      v1_release_url:
        'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
      v1_approved_at: '2026-12-26T09:00:00+00:00',
      v1_done_at: '2026-12-28T09:00:00+00:00',
    })
  })

  test('stores a done plan without steps that links its CI run', async () => {
    // Act
    const stored = await createTestUserSupabaseClient()
      .from('projectinfo')
      .insert({
        ...USE_APP_STATE,
        v1_definition: 'A React app keeps its state in the URL.',
        v1_proof_url: CI_RUN_URL,
        v1_release_url:
          'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
        v1_approved_at: '2026-12-26T09:00:00+00:00',
        v1_done_at: '2026-12-28T09:00:00+00:00',
      })

    // Assert
    expect(stored.error).toBeNull()
    expect(await readPlanThroughTheCard()).toEqual({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [],
      v1_proof_url:
        'https://github.com/laststance/use-app-state/actions/runs/1234567890',
      v1_release_url:
        'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
      v1_approved_at: '2026-12-26T09:00:00+00:00',
      v1_done_at: '2026-12-28T09:00:00+00:00',
    })
  })

  test('a comment save keeps the v1 plan', async () => {
    // Arrange
    const testUser = createTestUserSupabaseClient()
    const drafted = await testUser.from('projectinfo').insert({
      ...USE_APP_STATE,
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'README.md shows the install command', done: false }],
    })
    expect(drafted.error).toBeNull()

    // Act: the payload of updateCommentCore when no color is given
    const saved = await testUser
      .from('projectinfo')
      .upsert(
        { ...USE_APP_STATE, comment: 'waiting for the docs' },
        { onConflict: 'user_id,repo_key' },
      )

    // Assert
    expect(saved.error).toBeNull()
    expect(await readPlanThroughTheCard()).toEqual({
      v1_definition: 'A React app keeps its state in the URL.',
      v1_steps: [{ text: 'README.md shows the install command', done: false }],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  // Playwright's test has no test.each. Each case is its own test, and each
  // breaks one rule only: PostgreSQL names the check that refused the row.
  for (const refused of [
    {
      plan: 'whose definition has 281 characters',
      check: 'projectinfo_v1_definition_length',
      row: {
        v1_definition: 'd'.repeat(281),
        v1_steps: [{ text: 'README.md exists', done: false }],
      },
    },
    {
      plan: 'whose definition is only spaces',
      check: 'projectinfo_v1_definition_length',
      row: {
        v1_definition: '   ',
        v1_steps: [{ text: 'README.md exists', done: false }],
      },
    },
    {
      plan: 'whose definition ends with a space',
      check: 'projectinfo_v1_definition_length',
      row: {
        v1_definition: 'A React app keeps its state in the URL. ',
        v1_steps: [{ text: 'README.md exists', done: false }],
      },
    },
    {
      plan: 'whose definition is a tab and a line break',
      check: 'projectinfo_v1_definition_length',
      row: {
        v1_definition: '\t\n',
        v1_steps: [{ text: 'README.md exists', done: false }],
      },
    },
    {
      plan: 'with four steps',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'first', done: false },
          { text: 'second', done: false },
          { text: 'third', done: false },
          { text: 'fourth', done: false },
        ],
      },
    },
    {
      plan: 'with a step of 121 characters',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 's'.repeat(121), done: false }],
      },
    },
    {
      plan: 'with a step that is only spaces',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: '   ', done: false }],
      },
    },
    {
      plan: 'whose second step is only spaces',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'README.md exists', done: false },
          { text: '   ', done: false },
        ],
      },
    },
    {
      plan: 'with a step that is only an ideographic space',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: '\u3000', done: false }],
      },
    },
    {
      plan: 'with a step whose text has spaces around it',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: ' README.md exists ', done: false }],
      },
    },
    {
      plan: 'with two steps of the same text',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'README.md exists', done: false },
          { text: 'README.md exists', done: true },
        ],
      },
    },
    {
      // Texts are stored trimmed, so these two are the same step
      plan: 'with two steps that differ only by a trailing space',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'README.md exists', done: false },
          { text: 'README.md exists ', done: false },
        ],
      },
    },
    {
      plan: 'whose step text is a number',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 42, done: false }],
      },
    },
    {
      plan: 'with a step that does not say whether it is done',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md exists' }],
      },
    },
    {
      plan: 'whose done flag is a word',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md exists', done: 'false' }],
      },
    },
    {
      plan: 'with a step that carries another key',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md exists', done: false, owner: 'agent' }],
      },
    },
    {
      plan: 'whose steps are plain strings',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: ['README.md exists'],
      },
    },
    {
      plan: 'whose steps are not a list',
      check: 'projectinfo_v1_steps_shape',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: { text: 'README.md exists', done: false },
      },
    },
    {
      plan: 'that has steps and no definition',
      check: 'projectinfo_v1_plan_has_definition',
      row: { v1_steps: [{ text: 'README.md exists', done: false }] },
    },
    {
      plan: 'that has a proof link and no definition',
      check: 'projectinfo_v1_plan_has_definition',
      row: { v1_proof_url: CI_RUN_URL },
    },
    {
      plan: 'that has a release link and no definition',
      check: 'projectinfo_v1_plan_has_definition',
      row: {
        v1_release_url:
          'https://github.com/laststance/use-app-state/releases/tag/v1.0.0',
      },
    },
    {
      plan: 'that has an approval and no definition',
      check: 'projectinfo_v1_plan_has_definition',
      row: { v1_approved_at: '2026-12-26T09:00:00+00:00' },
    },
    {
      plan: 'that has no steps and no proof link',
      check: 'projectinfo_v1_no_steps_has_proof',
      row: { v1_definition: 'A React app keeps its state in the URL.' },
    },
    {
      plan: 'whose proof link is http',
      check: 'projectinfo_v1_links_https',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_proof_url:
          'http://github.com/laststance/use-app-state/actions/runs/1234567890',
      },
    },
    {
      plan: 'whose release link runs a script',
      check: 'projectinfo_v1_links_https',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md exists', done: true }],
        v1_release_url: 'javascript:alert(1)',
        v1_approved_at: '2026-12-26T09:00:00+00:00',
        v1_done_at: '2026-12-28T09:00:00+00:00',
      },
    },
    {
      plan: 'whose proof link has 2049 characters',
      check: 'projectinfo_v1_links_https',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_proof_url: `https://${'p'.repeat(2041)}`,
      },
    },
    {
      plan: 'that is done and was never approved',
      check: 'projectinfo_v1_done_is_complete',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [{ text: 'README.md exists', done: true }],
        v1_done_at: '2026-12-28T09:00:00+00:00',
      },
    },
    {
      plan: 'that is done with a step left',
      check: 'projectinfo_v1_done_is_complete',
      row: {
        v1_definition: 'A React app keeps its state in the URL.',
        v1_steps: [
          { text: 'README.md exists', done: true },
          { text: 'CI builds and tests the default branch', done: false },
        ],
        v1_approved_at: '2026-12-26T09:00:00+00:00',
        v1_done_at: '2026-12-28T09:00:00+00:00',
      },
    },
  ]) {
    test(`refuses a plan ${refused.plan}`, async () => {
      // Act: the owner's own session, which row level security lets write
      const stored = await createTestUserSupabaseClient()
        .from('projectinfo')
        .insert({ ...USE_APP_STATE, ...refused.row })

      // Assert
      expect(stored.error?.code).toBe('23514')
      expect(stored.error?.message).toContain(`"${refused.check}"`)
      expect(await readPlanThroughTheCard()).toBeNull()
    })
  }

  test('a visitor without an account cannot call the check of the steps', async () => {
    // Act
    const called = await createAnonSupabaseClient().rpc(
      'projectinfo_v1_steps_are_valid',
      { p_steps: [] },
    )

    // Assert: refused before the function runs
    expect(called.data).toBeNull()
    expect(called.error?.code).toBe('42501')
  })
})
