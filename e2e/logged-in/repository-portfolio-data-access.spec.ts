/**
 * Repository Portfolio Data Access E2E Tests
 *
 * What the database itself does with the stage, the priority and the next
 * action a user gave a GitHub repository, asked directly through the REST API
 * the way any holder of the public API key can. A page reads and writes the
 * rows of its own user only, so no page test would notice a policy or a check
 * that is missing. What an AI agent gets is in
 * agent-token-data-access.spec.ts.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import {
  OTHER_USER,
  REAL_AUTH,
  TEST_USER_ID,
  createAnonSupabaseClient,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
} from '../helpers/db-query'

/** GitHub ids of repositories only this spec writes rows for. */
const FIRST_REPOSITORY = 37600001
const SECOND_REPOSITORY = 37600002

/** A policy refused the row, or the role has no right on the table. */
const REFUSED = '42501'
/** A check of the table refused the row. */
const CHECK_VIOLATION = '23514'

/** Upsert options that leave the columns a request does not name alone. */
const NAMED_COLUMNS_ONLY = {
  onConflict: 'user_id,github_repo_id',
  defaultToNull: false,
} as const

/** Take away the rows of this spec, also after an interrupted run. */
async function removeSpecRows(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .delete()
    .in('github_repo_id', [FIRST_REPOSITORY, SECOND_REPOSITORY])
  if (error) throw new Error(`removeSpecRows failed: ${error.message}`)
}

/**
 * Give the second user a row, with the service role: the test user must never
 * be able to do that.
 */
async function insertRowOfOtherUser(): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .insert({
      user_id: OTHER_USER.id,
      github_repo_id: FIRST_REPOSITORY,
      stage: 'Waiting',
      next_action: 'Known to its owner only',
    })
  if (error) throw new Error(`insertRowOfOtherUser failed: ${error.message}`)
}

/**
 * What the table holds for the repositories of this spec, whoever owns it.
 * @returns The rows, ordered by user and repository, without timestamps.
 */
async function readStoredRows() {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('repository_portfolio')
    .select('user_id, github_repo_id, stage, priority, next_action')
    .in('github_repo_id', [FIRST_REPOSITORY, SECOND_REPOSITORY])
    .order('user_id')
    .order('github_repo_id')
  if (error) throw new Error(`readStoredRows failed: ${error.message}`)
  return data
}

test.describe('Repository portfolio data access', () => {
  test.beforeEach(removeSpecRows)
  test.afterEach(removeSpecRows)

  // Value: protects=a user keeps, reads, changes and takes away their own row, and an omitted field gets its default; fails_when=a grant, the owner policy or a default is missing; why_new=new table; seam=none; no_claim=what a page sends
  test('a signed-in user stores, changes and deletes the row of a repository of theirs', async () => {
    // Arrange
    const testUser = createTestUserSupabaseClient()

    // Act: no user id, no stage and no priority in the request
    const stored = await testUser
      .from('repository_portfolio')
      .insert({ github_repo_id: FIRST_REPOSITORY })
      .select('user_id, github_repo_id, stage, priority, next_action')
    const changed = await testUser
      .from('repository_portfolio')
      .update({ stage: 'Active' })
      .eq('github_repo_id', FIRST_REPOSITORY)
      .select('stage')
    const deleted = await testUser
      .from('repository_portfolio')
      .delete()
      .eq('github_repo_id', FIRST_REPOSITORY)
      .select('github_repo_id')

    // Assert
    expect(stored.error).toBeNull()
    expect(stored.data).toEqual([
      {
        user_id: TEST_USER_ID,
        github_repo_id: 37600001,
        stage: 'Inbox',
        priority: 'Normal',
        next_action: '',
      },
    ])
    expect(changed.data).toEqual([{ stage: 'Active' }])
    expect(deleted.data).toEqual([{ github_repo_id: 37600001 }])
    expect(await readStoredRows()).toEqual([])
  })

  // Value: protects=the row of another account is neither read, changed nor deleted, and one repository holds a row for each user; fails_when=the owner policy reads anything but auth.uid() or the key leaves out the user; why_new=new table; seam=none; no_claim=none beyond protects
  test('a signed-in user neither sees nor changes the row another user has for the same repository', async () => {
    // Arrange
    await insertRowOfOtherUser()
    const testUser = createTestUserSupabaseClient()

    // Act: row level security hides the row, so each statement matches none
    const read = await testUser.from('repository_portfolio').select('*')
    const changed = await testUser
      .from('repository_portfolio')
      .update({ stage: 'Archived' })
      .eq('user_id', OTHER_USER.id)
      .select('github_repo_id')
    const deleted = await testUser
      .from('repository_portfolio')
      .delete()
      .eq('user_id', OTHER_USER.id)
      .select('github_repo_id')
    const own = await testUser
      .from('repository_portfolio')
      .insert({ github_repo_id: FIRST_REPOSITORY, stage: 'Paused' })

    // Assert
    expect(read.error).toBeNull()
    expect(read.data).toEqual([])
    expect(changed.error).toBeNull()
    expect(changed.data).toEqual([])
    expect(deleted.error).toBeNull()
    expect(deleted.data).toEqual([])
    expect(own.error).toBeNull()
    expect(await readStoredRows()).toEqual([
      {
        user_id: TEST_USER_ID,
        github_repo_id: 37600001,
        stage: 'Paused',
        priority: 'Normal',
        next_action: '',
      },
      {
        user_id: OTHER_USER.id,
        github_repo_id: 37600001,
        stage: 'Waiting',
        priority: 'Normal',
        next_action: 'Known to its owner only',
      },
    ])
  })

  // Value: protects=nobody writes a row in the name of another account; fails_when=the policy lacks its WITH CHECK; why_new=new table, an upsert and a handover take other paths than an insert; seam=none; no_claim=none beyond protects
  test('a signed-in user cannot write a row in the name of another user', async () => {
    // Arrange
    const testUser = createTestUserSupabaseClient()
    const own = await testUser
      .from('repository_portfolio')
      .insert({ github_repo_id: SECOND_REPOSITORY })
    expect(own.error).toBeNull()
    const planted = {
      user_id: OTHER_USER.id,
      github_repo_id: FIRST_REPOSITORY,
      stage: 'Done',
    }

    // Act
    const inserted = await testUser.from('repository_portfolio').insert(planted)
    const upserted = await testUser
      .from('repository_portfolio')
      .upsert(planted, NAMED_COLUMNS_ONLY)
    const handedOver = await testUser
      .from('repository_portfolio')
      .update({ user_id: OTHER_USER.id })
      .eq('github_repo_id', SECOND_REPOSITORY)

    // Assert: only the row of the test user is there
    expect(inserted.error?.code).toBe(REFUSED)
    expect(upserted.error?.code).toBe(REFUSED)
    expect(handedOver.error?.code).toBe(REFUSED)
    expect(await readStoredRows()).toEqual([
      {
        user_id: TEST_USER_ID,
        github_repo_id: 37600002,
        stage: 'Inbox',
        priority: 'Normal',
        next_action: '',
      },
    ])
  })

  // Value: protects=the public API key alone opens nothing; fails_when=anon keeps the SELECT the schema gives by default, or a policy lets it through; why_new=new table; seam=none; no_claim=none beyond protects
  test('a visitor without a session reads no row and writes none', async () => {
    // Arrange
    await insertRowOfOtherUser()
    const visitor = createAnonSupabaseClient()

    // Act
    const read = await visitor.from('repository_portfolio').select('*')
    const inserted = await visitor
      .from('repository_portfolio')
      .insert({ user_id: OTHER_USER.id, github_repo_id: SECOND_REPOSITORY })
    const changed = await visitor
      .from('repository_portfolio')
      .update({ stage: 'Archived' })
      .eq('github_repo_id', FIRST_REPOSITORY)
    const deleted = await visitor
      .from('repository_portfolio')
      .delete()
      .eq('github_repo_id', FIRST_REPOSITORY)

    // Assert: the role has no right on the table, and the row is as it was
    expect(read.data).toBeNull()
    expect(read.error?.code).toBe(REFUSED)
    expect(inserted.error?.code).toBe(REFUSED)
    expect(changed.error?.code).toBe(REFUSED)
    expect(deleted.error?.code).toBe(REFUSED)
    expect(await readStoredRows()).toEqual([
      {
        user_id: OTHER_USER.id,
        github_repo_id: 37600001,
        stage: 'Waiting',
        priority: 'Normal',
        next_action: 'Known to its owner only',
      },
    ])
  })

  // Value: protects=the table holds only values a page can show; fails_when=a check is missing or lets one more value through; why_new=the unit test compares texts, this one asks the database; seam=none; no_claim=none beyond protects
  for (const { value, row, constraint } of [
    {
      value: 'an unknown stage',
      row: { stage: 'Shipped' },
      constraint: 'repository_portfolio_stage_known',
    },
    {
      value: 'an unknown priority',
      row: { priority: 'Urgent' },
      constraint: 'repository_portfolio_priority_known',
    },
    {
      value: 'a repository id of 0',
      row: { github_repo_id: 0 },
      constraint: 'repository_portfolio_github_repo_id_positive',
    },
    {
      value: 'a next action of 281 characters',
      row: { next_action: 'a'.repeat(281) },
      constraint: 'repository_portfolio_next_action_length',
    },
  ]) {
    test(`${value} is refused, and the good row of the same request is not stored either`, async () => {
      // Act
      const { error } = await createTestUserSupabaseClient()
        .from('repository_portfolio')
        .insert(
          [
            { github_repo_id: FIRST_REPOSITORY },
            { github_repo_id: SECOND_REPOSITORY, ...row },
          ],
          { defaultToNull: false },
        )

      // Assert
      expect(error?.code).toBe(CHECK_VIOLATION)
      expect(error?.message).toContain(constraint)
      expect(await readStoredRows()).toEqual([])
    })
  }

  // Value: protects=a next action of exactly 280 characters, emoji included, is kept whole; fails_when=the check counts bytes or stops one short; why_new=the refusal above does not show that the limit itself passes; seam=none; no_claim=how a page counts
  test('a next action of 280 characters is stored whole', async () => {
    // Arrange: 280 characters, and more than 280 bytes
    const nextAction = `${'あ'.repeat(279)}🚀`

    // Act
    const { data, error } = await createTestUserSupabaseClient()
      .from('repository_portfolio')
      .insert({ github_repo_id: FIRST_REPOSITORY, next_action: nextAction })
      .select('next_action')
      .single()

    // Assert
    expect(error).toBeNull()
    expect(data).toEqual({ next_action: nextAction })
  })

  // Value: protects=moving many repositories to a stage keeps what the user wrote for each, and updated_at tells when; fails_when=a default overwrites a stored column or the trigger is missing; why_new=new table; seam=none; no_claim=the Server Action that will send this
  test('an upsert that names only the stage keeps the priority and the next action', async () => {
    // Arrange: one repository has a row from long ago, the other has none
    const testUser = createTestUserSupabaseClient()
    const seeded = await testUser.from('repository_portfolio').insert({
      github_repo_id: FIRST_REPOSITORY,
      priority: 'High',
      next_action: 'Publish the guide',
      created_at: '2020-01-01T00:00:00+00:00',
      updated_at: '2020-01-01T00:00:00+00:00',
    })
    expect(seeded.error).toBeNull()

    // Act
    const moved = await testUser.from('repository_portfolio').upsert(
      [
        {
          user_id: TEST_USER_ID,
          github_repo_id: FIRST_REPOSITORY,
          stage: 'Polish',
        },
        {
          user_id: TEST_USER_ID,
          github_repo_id: SECOND_REPOSITORY,
          stage: 'Polish',
        },
      ],
      NAMED_COLUMNS_ONLY,
    )

    // Assert
    expect(moved.error).toBeNull()
    expect(await readStoredRows()).toEqual([
      {
        user_id: TEST_USER_ID,
        github_repo_id: 37600001,
        stage: 'Polish',
        priority: 'High',
        next_action: 'Publish the guide',
      },
      {
        user_id: TEST_USER_ID,
        github_repo_id: 37600002,
        stage: 'Polish',
        priority: 'Normal',
        next_action: '',
      },
    ])
    const { data: times } = await testUser
      .from('repository_portfolio')
      .select('created_at, updated_at')
      .eq('github_repo_id', FIRST_REPOSITORY)
      .single()
    expect(times?.created_at).toBe('2020-01-01T00:00:00+00:00')
    expect(times?.updated_at).not.toBe('2020-01-01T00:00:00+00:00')
  })

  // Value: protects=nothing of an account is left after it is deleted; fails_when=the foreign key does not cascade; why_new=new table; seam=none; no_claim=the Delete Account button
  test(
    'deleting an account deletes the rows of that account',
    REAL_AUTH,
    async () => {
      // Arrange: a throwaway user, never one of the seed
      const admin = createServiceRoleSupabaseClient()
      const created = await admin.auth.admin.createUser({
        email: `repository-portfolio-cascade-${crypto.randomUUID()}@gitbox.dev`,
        password: 'throwaway-password-1',
        email_confirm: true,
      })
      expect(created.error).toBeNull()
      const userId = created.data.user?.id
      if (typeof userId !== 'string') {
        throw new Error('createUser returned no id')
      }

      try {
        const stored = await admin
          .from('repository_portfolio')
          .insert({ user_id: userId, github_repo_id: FIRST_REPOSITORY })
          .select('user_id')
        expect(stored.error).toBeNull()
        expect(stored.data).toEqual([{ user_id: userId }])

        // Act
        const deleted = await admin.auth.admin.deleteUser(userId)

        // Assert
        expect(deleted.error).toBeNull()
        expect(await readStoredRows()).toEqual([])
      } finally {
        await admin.auth.admin.deleteUser(userId)
      }
    },
  )
})
