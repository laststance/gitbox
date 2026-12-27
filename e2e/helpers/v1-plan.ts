/**
 * V1 Plan Helpers for E2E Tests
 *
 * Most tests of a v1 plan start from one that is already there, as after an
 * agent wrote it through MCP. These helpers put one in the database for a
 * repository of the test user, and read it back. Most take
 * laststance/use-app-state (card 5 on the Test Board), which has no project
 * info in the seed. The mock GitHub does not know that one, so the pages over
 * all boards do not list it: tests of those name another repository.
 */

import { TEST_USER_ID, createServiceRoleSupabaseClient } from './db-query'

/** The repository of card 5. */
const REPOSITORY_OF_CARD_5 = 'laststance/use-app-state'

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
 * Save a plan for a repository, in place of the one it has. Its note, links
 * and comment stay.
 * @param repository - `owner/name`, as the seed spells it.
 * @param plan - The columns to set; the others are empty. `{}` clears the plan.
 * @returns Nothing, once the row is stored.
 * @example
 * await saveV1Plan('laststance/nsx', { v1_definition: 'A user can sign in.', v1_steps: [{ text: 'README.md exists', done: false }] })
 */
export async function saveV1Plan(
  repository: string,
  plan: Partial<StoredV1Plan>,
): Promise<void> {
  const [repo_owner = '', repo_name = ''] = repository.split('/')
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .upsert(
      {
        user_id: TEST_USER_ID,
        repo_owner,
        repo_name,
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
  if (error) throw new Error(`saveV1Plan failed: ${error.message}`)
}

/**
 * The plan of a repository as it is stored.
 * @param repository - `owner/name` in lower case.
 * @returns The v1 columns.
 * @example
 * (await readV1Plan('laststance/nsx')).v1_done_at // => null while it is open
 */
export async function readV1Plan(repository: string): Promise<StoredV1Plan> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .select(
      'v1_definition, v1_steps, v1_proof_url, v1_release_url, v1_approved_at, v1_done_at',
    )
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', repository)
    .single()
  if (error) throw new Error(`readV1Plan failed: ${error.message}`)
  return data
}

/**
 * {@link saveV1Plan} for the repository of card 5.
 * @param plan - As there.
 * @returns Nothing, once the row is stored.
 * @example
 * await saveV1PlanOfCard5({ v1_definition: 'A user can sign in.', v1_steps: [{ text: 'README.md exists', done: false }] })
 */
export const saveV1PlanOfCard5 = async (
  plan: Partial<StoredV1Plan>,
): Promise<void> => saveV1Plan(REPOSITORY_OF_CARD_5, plan)

/**
 * {@link readV1Plan} for the repository of card 5.
 * @returns The v1 columns.
 * @example
 * expect((await readV1PlanOfCard5()).v1_approved_at).toBeNull()
 */
export const readV1PlanOfCard5 = async (): Promise<StoredV1Plan> =>
  readV1Plan(REPOSITORY_OF_CARD_5)

/** Take the project info of card 5 away. seed.sql gives it none. */
export async function removeV1PlanOfCard5(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('projectinfo')
    .delete()
    .eq('user_id', TEST_USER_ID)
    .eq('repo_key', REPOSITORY_OF_CARD_5)
  if (error) throw new Error(`removeV1PlanOfCard5 failed: ${error.message}`)
}
