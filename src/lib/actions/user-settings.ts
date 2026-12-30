'use server'

import * as Sentry from '@sentry/nextjs'
import { refresh } from 'next/cache'
import { z } from 'zod'

import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import {
  PAGE_SWITCH_COLUMNS,
  readPageSwitches,
  type OnboardingColumn,
  type OnboardingPageId,
  type PageSwitchColumn,
  type PageSwitches,
} from '@/lib/page-switches/model'
import {
  boardsPageSubtitleSchema,
  boardsPageTitleSchema,
  onboardingSwitchSchema,
  pageSwitchSchema,
} from '@/lib/validations/user-settings'

import { withAuthResultRateLimit } from './auth-guard'
import { ActionUserError, type ActionResult } from './types'

/**
 * Updates the boards page title for the current user.
 * Uses upsert to create the user_settings row on first edit.
 * Empty string is stored as NULL (reverts to default on next load).
 *
 * @example
 * const result = await updateBoardsPageTitle('My Projects')
 * // => { success: true, data: { title: 'My Projects' } }
 */
export async function updateBoardsPageTitle(
  title: string,
): Promise<ActionResult<{ title: string }>> {
  const parsed = boardsPageTitleSchema.safeParse(title)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid title',
    }
  }

  // Store empty string as null in DB for cleaner querying
  const dbValue = parsed.data === '' ? null : parsed.data

  return withAuthResultRateLimit('userSettings', async (supabase, claims) => {
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: claims.sub,
        boards_page_title: dbValue,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )

    if (error) {
      Sentry.captureException(error, {
        extra: { context: 'Update boards page title', userId: claims.sub },
      })
      throw new Error('Failed to update title')
    }

    return { title: parsed.data }
  })
}

/**
 * Updates the boards page subtitle for the current user.
 * Uses upsert to create the user_settings row on first edit.
 * Empty string is stored as NULL (reverts to default on next load).
 *
 * @example
 * const result = await updateBoardsPageSubtitle('Track my open-source work')
 * // => { success: true, data: { subtitle: 'Track my open-source work' } }
 */
export async function updateBoardsPageSubtitle(
  subtitle: string,
): Promise<ActionResult<{ subtitle: string }>> {
  const parsed = boardsPageSubtitleSchema.safeParse(subtitle)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid subtitle',
    }
  }

  // Store empty string as null in DB for cleaner querying
  const dbValue = parsed.data === '' ? null : parsed.data

  return withAuthResultRateLimit('userSettings', async (supabase, claims) => {
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: claims.sub,
        boards_page_subtitle: dbValue,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )

    if (error) {
      Sentry.captureException(error, {
        extra: { context: 'Update boards page subtitle', userId: claims.sub },
      })
      throw new Error('Failed to update subtitle')
    }

    return { subtitle: parsed.data }
  })
}

/**
 * Turns a page of the sidebar on or off for the current user. Called by
 * {@link PageSwitchList}.
 *
 * Writes the column of that page alone, so two tabs that turn off two pages do
 * not undo each other, and answers with all of them.
 *
 * `refresh()` and not `revalidatePath`: that one would empty the cached list of
 * the repositories on GitHub too.
 *
 * @param pageId - The page. A browser can send anything, so it is checked.
 * @param isOn - Whether its links are shown and its address works.
 * @returns The switches of all pages, with the time after the write.
 * @example
 * await setPageSwitch('focus', false)
 * // => { success: true, data: { offPageIds: ['focus'], onboardingPageIds: [], at: 1798628400000 } }
 */
export async function setPageSwitch(
  pageId: SidebarPageId,
  isOn: boolean,
): Promise<ActionResult<PageSwitches>> {
  const parsed = pageSwitchSchema.safeParse({ pageId, isOn })
  if (!parsed.success) return { success: false, error: 'Unknown page' }

  const saved = await writePageSwitch({
    [`show_${parsed.data.pageId}`]: parsed.data.isOn,
  })
  if (saved.success) refresh()
  return saved
}

/**
 * Sets whether a page offers its onboarding to the current user. Called by
 * {@link OnboardingHost} when the user has seen the last step, and by
 * {@link OnboardingSwitchList}.
 *
 * No `refresh()`: it would ask GitHub for the whole page again. The answer is
 * all a page needs, and it goes into the slice `pageSwitches`.
 *
 * @param pageId - The page. A browser can send anything, so it is checked.
 * @param isOn - Whether the button that plays it stands beside the title.
 * @returns The switches of all pages, with the time after the write.
 * @example
 * await setOnboardingSwitch('inbox', false)
 * // => { success: true, data: { offPageIds: [], onboardingPageIds: ['focus'], at: 1798628400000 } }
 */
export async function setOnboardingSwitch(
  pageId: OnboardingPageId,
  isOn: boolean,
): Promise<ActionResult<PageSwitches>> {
  const parsed = onboardingSwitchSchema.safeParse({ pageId, isOn })
  if (!parsed.success) return { success: false, error: 'Unknown page' }

  return writePageSwitch({
    [`show_onboarding_${parsed.data.pageId}`]: parsed.data.isOn,
  })
}

/** Writes one switch of the current user, and answers with all of them. */
async function writePageSwitch(
  change: Partial<Record<PageSwitchColumn | OnboardingColumn, boolean>>,
): Promise<ActionResult<PageSwitches>> {
  return withAuthResultRateLimit('userSettings', async (supabase, claims) => {
    const { data, error } = await supabase
      .from('user_settings')
      .upsert({ user_id: claims.sub, ...change }, { onConflict: 'user_id' })
      .select(PAGE_SWITCH_COLUMNS)
      .single()

    if (error) {
      Sentry.captureException(error, {
        extra: { context: 'Set page switch', userId: claims.sub },
      })
      throw new ActionUserError('The change could not be saved. Try again.')
    }

    // After the write: a read that began before it is older
    return { ...readPageSwitches(data), at: Date.now() }
  })
}

/**
 * Allows the current user a repository on several boards, or on one only. Called
 * by {@link SeveralBoardsSwitch}.
 *
 * Off again keeps the cards that are there: the database asks for this setting
 * when a card is added, and at no other time.
 *
 * @param isAllowed - The choice. A browser can send anything, so it is checked.
 * @returns What is stored now, with the time after the write.
 * @example
 * await setRepositoriesOnSeveralBoards(true)
 * // => { success: true, data: { isAllowed: true, at: 1798628400000 } }
 */
export async function setRepositoriesOnSeveralBoards(
  isAllowed: boolean,
): Promise<ActionResult<{ isAllowed: boolean; at: number }>> {
  const parsed = z.boolean().safeParse(isAllowed)
  if (!parsed.success) return { success: false, error: 'Invalid setting' }

  return withAuthResultRateLimit('userSettings', async (supabase, claims) => {
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: claims.sub,
        allow_repository_on_several_boards: parsed.data,
      },
      { onConflict: 'user_id' },
    )

    if (error) {
      Sentry.captureException(error, {
        extra: {
          context: 'Set repositories on several boards',
          userId: claims.sub,
        },
      })
      throw new ActionUserError('The change could not be saved. Try again.')
    }

    // After the write: a read that began before it is older
    const at = Date.now()
    refresh()
    return { isAllowed: parsed.data, at }
  })
}
