/**
 * V1 Plan Helpers for E2E Tests
 *
 * An agent writes the v1 plan of a repository through MCP, so on the board a
 * plan is something that is already there. These helpers put one in the
 * database for laststance/use-app-state (card 5 of the test user on the Test
 * Board), which has no project info in the seed, and take it away again.
 */

import { TEST_USER_ID, createServiceRoleSupabaseClient } from './db-query'

/** The repository of card 5. */
const REPOSITORY = {
  repo_owner: 'laststance',
  repo_name: 'use-app-state',
} as const

/** The v1 columns of `projectinfo`, as the database holds them. */
export interface StoredV1Plan {
  v1_definition: string | null
  v1_steps: { text: string; done: boolean }[]
  v1_proof_url: string | null
  v1_release_url: string | null
  v1_approved_at: string | null
  v1_done_at: string | null
}

/**
 * Save a plan for the repository of card 5, in place of the one it has.
 * @param plan - The columns to set; the others are empty.
 * @example
 * await saveV1PlanOfCard5({ v1_definition: 'A user can sign in.', v1_steps: [{ text: 'README.md exists', done: false }] })
 */
export async function saveV1PlanOfCard5(
  plan: Partial<StoredV1Plan>,
): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .upsert(
      {
        user_id: TEST_USER_ID,
        ...REPOSITORY,
        v1_definition: null,
        v1_steps: [],
        v1_proof_url: null,
        v1_release_url: null,
        v1_approved_at: null,
        v1_done_at: null,
        ...plan,
      },
      { onConflict: 'user_id,repo_key' },
    )
  if (error) throw new Error(`saveV1PlanOfCard5 failed: ${error.message}`)
}

/**
 * The plan of the repository of card 5 as it is stored.
 * @returns The v1 columns.
 */
export async function readV1PlanOfCard5(): Promise<StoredV1Plan> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .select(
      'v1_definition, v1_steps, v1_proof_url, v1_release_url, v1_approved_at, v1_done_at',
    )
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', 'laststance/use-app-state')
    .single()
  if (error) throw new Error(`readV1PlanOfCard5 failed: ${error.message}`)
  return data
}

/** Take the project info of card 5 away. seed.sql gives it none. */
export async function removeV1PlanOfCard5(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', 'laststance/use-app-state')
  if (error) throw new Error(`removeV1PlanOfCard5 failed: ${error.message}`)
}
