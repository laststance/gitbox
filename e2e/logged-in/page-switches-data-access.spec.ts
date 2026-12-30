/**
 * Page Switches Data Access E2E Tests
 *
 * What the database itself does with the switches of the pages (issue #457) and
 * of their onboardings (issue #464), asked through the REST API the way any
 * signed-in browser can.
 *
 * Each page has a column of its own in `user_settings`, so a save writes the
 * page it names and no other. The unit tests of the server action replace the
 * database with a stub; only a real one can show that.
 *
 * These tests talk to the database, not to a page.
 */

import { expect, test } from '@playwright/test'

import {
  OTHER_USER,
  TEST_USER_ID,
  createServiceRoleSupabaseClient,
  createTestUserSupabaseClient,
  resetUserSettings,
} from '../helpers/db-query'

const SWITCHES =
  'show_inbox, show_focus, show_cockpit, show_vigil, show_boards, show_favorites'

const EVERY_PAGE_ON = {
  show_inbox: true,
  show_focus: true,
  show_cockpit: true,
  show_vigil: true,
  show_boards: true,
  show_favorites: true,
}

/** Reads the switches of a user, whoever asks. */
async function readSwitches(userId: string): Promise<unknown> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .select(SWITCHES)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(`readSwitches failed: ${error.message}`)
  return data
}

/** Takes the row of a user away. */
async function removeRow(userId: string): Promise<void> {
  const { error } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .delete()
    .eq('user_id', userId)
  if (error) throw new Error(`removeRow failed: ${error.message}`)
}

test.beforeEach(resetUserSettings)
test.afterAll(async () => {
  await removeRow(OTHER_USER.id)
  await resetUserSettings()
})

// Value: protects=two tabs that turn off two pages do not undo each other; fails_when=the pages share a column, or an upsert of one resets the others; why_new=new columns; seam=the two saves come from one client, one after the other; no_claim=the server action
test('a save of one page leaves the switches of the others as they are', async () => {
  // Arrange
  const supabase = createTestUserSupabaseClient()
  const save = async (change: object): Promise<void> => {
    const { error } = await supabase
      .from('user_settings')
      .upsert({ user_id: TEST_USER_ID, ...change }, { onConflict: 'user_id' })
    expect(error).toBeNull()
  }

  // Act
  await save({ show_focus: false })
  await save({ show_favorites: false })

  // Assert
  expect(await readSwitches(TEST_USER_ID)).toEqual({
    ...EVERY_PAGE_ON,
    show_focus: false,
    show_favorites: false,
  })
})

// Value: protects=nobody loses a page they did not turn off: a row made for something else has every page on; fails_when=a column has no default, or the default is off; why_new=new columns; seam=none; no_claim=a user without a row, see load-page-switches.test.ts
test('a row that is made for the title of the boards page has every page on', async () => {
  // Arrange
  await removeRow(TEST_USER_ID)

  // Act
  const { error } = await createTestUserSupabaseClient()
    .from('user_settings')
    .insert({ user_id: TEST_USER_ID, boards_page_title: 'My Projects' })

  // Assert
  expect(error).toBeNull()
  expect(await readSwitches(TEST_USER_ID)).toEqual(EVERY_PAGE_ON)
})

// Value: protects=everyone is offered every onboarding, and one that is finished in one tab does not bring another back; fails_when=a column has no default, the default is off, or the pages share a column; why_new=new columns; seam=the two saves come from one client, one after the other; no_claim=who may read and write them, which the test below shows for the whole row
test('every onboarding is on in a new row, and each is turned off alone', async () => {
  // Arrange
  await removeRow(TEST_USER_ID)
  const save = async (change: object): Promise<void> => {
    const { error } = await createTestUserSupabaseClient()
      .from('user_settings')
      .upsert({ user_id: TEST_USER_ID, ...change }, { onConflict: 'user_id' })
    expect(error).toBeNull()
  }
  const readOnboardings = async (): Promise<unknown> => {
    const { data } = await createTestUserSupabaseClient()
      .from('user_settings')
      .select(
        'show_onboarding_inbox, show_onboarding_focus, show_onboarding_cockpit, show_onboarding_vigil, show_onboarding_boards',
      )
      .eq('user_id', TEST_USER_ID)
      .single()
    return data
  }

  // Act
  await save({ boards_page_title: 'My Projects' })

  // Assert
  const everyOnboarding = {
    show_onboarding_inbox: true,
    show_onboarding_focus: true,
    show_onboarding_cockpit: true,
    show_onboarding_vigil: true,
    show_onboarding_boards: true,
  }
  expect(await readOnboardings()).toEqual(everyOnboarding)

  // Act
  await save({ show_onboarding_inbox: false })
  await save({ show_onboarding_vigil: false })

  // Assert
  expect(await readOnboardings()).toEqual({
    ...everyOnboarding,
    show_onboarding_inbox: false,
    show_onboarding_vigil: false,
  })
})

// Value: protects=a user turns pages off for themselves only; fails_when=the policies do not cover the new columns; why_new=new columns; seam=none; no_claim=an agent's token, see agent-token-data-access.spec.ts
test('the switches of another user cannot be read or written', async () => {
  // Arrange
  const { error: seedError } = await createServiceRoleSupabaseClient()
    .from('user_settings')
    .upsert({ user_id: OTHER_USER.id, show_vigil: false })
  expect(seedError).toBeNull()
  const supabase = createTestUserSupabaseClient()

  // Act
  const read = await supabase
    .from('user_settings')
    .select(SWITCHES)
    .eq('user_id', OTHER_USER.id)
  const write = await supabase
    .from('user_settings')
    .update({ show_vigil: true })
    .eq('user_id', OTHER_USER.id)
    .select('user_id')

  // Assert
  expect(read.data).toEqual([])
  expect(write.data).toEqual([])
  expect(await readSwitches(OTHER_USER.id)).toEqual({
    ...EVERY_PAGE_ON,
    show_vigil: false,
  })
})
