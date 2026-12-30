/**
 * Project Info CRUD Operations
 *
 * Thin wrappers around the core functions of project-info-core.ts and, for
 * the v1 plan of a repository, v1-plan-core.ts, and for its website,
 * website-link-core.ts.
 * All logic is centralized in the core modules; this file only provides
 * the 'use server' boundary. The read goes through {@link withAuthResult}.
 * Each write goes through {@link withAuthResultRateLimit} on the
 * `projectInfo` key: a signed-in browser can call them with any arguments,
 * and the rows they make survive the card. A sentence the core throws as
 * {@link ActionUserError} reaches the Note dialog; any other failure becomes
 * the guard's generic message.
 *
 * @see project-info-core.ts for core implementation
 * @see v1-plan-core.ts for the rules of a v1 plan
 * @see website-link-core.ts for the website a card's title opens
 */

'use server'

import type { V1Plan, V1PlanEdit } from '@/lib/models/domain'
import type { CommentColor } from '@/lib/supabase/types'
import type { NoteAndLinks } from '@/lib/utils/merge-note-edits'

import { withAuthResult, withAuthResultRateLimit } from './auth-guard'
import {
  getProjectInfoCore,
  upsertProjectInfoCore,
  updateCommentCore,
  updateCommentColorCore,
  updateCommentVisibilityCore,
  deleteCommentCore,
  type NoteSave,
  type ProjectInfoData,
} from './project-info-core'
import type { ActionResult } from './types'
import { changeDrawnV1PlanCore, writeDrawnV1PlanCore } from './v1-plan-core'
import { setWebsiteCore } from './website-link-core'
export type {
  NoteSave,
  ProjectLink,
  ProjectInfoData,
  CommentData,
} from './project-info-core'

/**
 * Get project info for a repo card
 *
 * @param repoCardId - RepoCard ID
 * @returns
 * - On success: `{ success: true, data: ProjectInfoData | null }`
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await getProjectInfo('card-uuid-123')
 * if (result.success) console.log(result.data)
 */
export async function getProjectInfo(
  repoCardId: string,
): Promise<ActionResult<ProjectInfoData | null>> {
  // A read: no rate limit. A sentence from the core reaches the Note dialog;
  // anything else becomes the guard's generic message.
  return withAuthResult(async () => getProjectInfoCore(repoCardId))
}

/**
 * Save the note and the links of a repo card's repository. Called by the note
 * dialog, on a board and on Project Cockpit.
 *
 * @param repoCardId - RepoCard ID
 * @param data - What the user made of the note and the links
 * @param base - The note and the links the dialog started from
 * @returns
 * - On success: the {@link NoteSave}, which says whether the note was written
 *   or was changed elsewhere, and `savedAt`, taken after it by the clock of the
 *   server: a page that was read later holds the note
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await upsertProjectInfo(
 *   'card-uuid-123',
 *   { note: 'One, typed', links: [{ type: 'vercel', url: 'https://...' }] },
 *   { note: 'One', links: [] },
 * )
 */
export async function upsertProjectInfo(
  repoCardId: string,
  data: ProjectInfoData,
  base: NoteAndLinks,
): Promise<ActionResult<NoteSave & { savedAt: number }>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) => {
    const save = await upsertProjectInfoCore(
      supabase,
      claims.sub,
      repoCardId,
      data,
      base,
    )
    return { ...save, savedAt: Date.now() }
  })
}

/**
 * Update comment for a single repo card
 *
 * @param repoCardId - RepoCard ID
 * @param comment - New comment text (max 2000 chars)
 * @param color - Optional color for the comment
 * @returns
 * - On success: `{ success: true, data: undefined }`
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await updateComment('card-1', 'Updated comment text')
 */
export async function updateComment(
  repoCardId: string,
  comment: string,
  color?: CommentColor,
): Promise<ActionResult<void>> {
  return withAuthResultRateLimit('projectInfo', async () => {
    await updateCommentCore(repoCardId, comment, color)
  })
}

/**
 * Update comment color for a single repo card
 *
 * @param repoCardId - RepoCard ID
 * @param color - New color to set
 * @returns
 * - On success: `{ success: true, data: undefined }`
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await updateCommentColor('card-1', 'blue')
 */
export async function updateCommentColor(
  repoCardId: string,
  color: CommentColor,
): Promise<ActionResult<void>> {
  return withAuthResultRateLimit('projectInfo', async () => {
    await updateCommentColorCore(repoCardId, color)
  })
}

/**
 * Show or hide the comment of a single repo card. Called by the items Hide
 * Comment and Show Comment of a card's menu.
 *
 * @param repoCardId - RepoCard ID
 * @param showComment - `true` shows it, `false` hides it, `null` follows the
 *   board's setting Inline Comment
 * @returns
 * - On success: `{ success: true, data: undefined }`
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await updateCommentVisibility('card-1', false)
 */
export async function updateCommentVisibility(
  repoCardId: string,
  showComment: boolean | null,
): Promise<ActionResult<void>> {
  return withAuthResultRateLimit('projectInfo', async () => {
    await updateCommentVisibilityCore(repoCardId, showComment)
  })
}

/**
 * Delete comment for a single repo card
 *
 * Clears the comment text and resets color to default.
 * Does NOT delete the projectinfo row (preserves note, links).
 *
 * @param repoCardId - RepoCard ID
 * @returns
 * - On success: `{ success: true, data: undefined }`
 * - On error: `{ success: false, error: string }`
 *
 * @example
 * const result = await deleteComment('card-1')
 */
export async function deleteComment(
  repoCardId: string,
): Promise<ActionResult<void>> {
  return withAuthResultRateLimit('projectInfo', async () => {
    await deleteCommentCore(repoCardId)
  })
}

/**
 * Approve the draft of a repository's v1 plan. Called by the button Approve of
 * the v1 block on a card.
 *
 * @param repoCardId - RepoCard ID
 * @param drawnPlan - The plan the card shows
 * @returns
 * - On success: `{ success: true, data: V1Plan }`, the plan as stored
 * - When the card shows another plan than the stored one:
 *   `{ success: false, error: string, errorCode: 'V1_PLAN_CHANGED' }`
 * - On any other error: `{ success: false, error: string }`
 *
 * @example
 * const result = await approveV1Plan('card-1', plan)
 */
export async function approveV1Plan(
  repoCardId: string,
  drawnPlan: V1Plan,
): Promise<ActionResult<V1Plan | null>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    changeDrawnV1PlanCore(supabase, claims.sub, repoCardId, drawnPlan, {
      type: 'approve',
    }),
  )
}

/**
 * Write the v1 plan of a repository as the owner typed it, in the state the
 * owner chose. Called by the button Save of the v1 plan dialog, which a card
 * opens with "Add v1 Plan" or "Edit v1 Plan".
 *
 * @param repoCardId - RepoCard ID
 * @param drawnPlan - The plan the card shows, `null` when it shows none
 * @param edit - The definition, the steps, the proof link and the state
 * @returns As {@link approveV1Plan}
 *
 * @example
 * const result = await writeV1Plan('card-1', null, {
 *   definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null, state: 'draft',
 * })
 */
export async function writeV1Plan(
  repoCardId: string,
  drawnPlan: V1Plan | null,
  edit: V1PlanEdit,
): Promise<ActionResult<V1Plan | null>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    writeDrawnV1PlanCore(supabase, claims.sub, repoCardId, drawnPlan, edit),
  )
}

/**
 * Tick or untick a step of an approved v1 plan. Called by a tick box of the v1
 * block on a card.
 *
 * @param repoCardId - RepoCard ID
 * @param drawnPlan - The plan the card shows
 * @param step - The text of the step
 * @param done - Whether the step is done
 * @returns As {@link approveV1Plan}
 *
 * @example
 * const result = await checkV1Step('card-1', plan, 'README.md exists', true)
 */
export async function checkV1Step(
  repoCardId: string,
  drawnPlan: V1Plan,
  step: string,
  done: boolean,
): Promise<ActionResult<V1Plan | null>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    changeDrawnV1PlanCore(supabase, claims.sub, repoCardId, drawnPlan, {
      type: 'checkStep',
      step,
      done,
    }),
  )
}

/**
 * Mark a repository v1 done when no step of its plan is left. Called by the
 * button Mark v1 Done of the v1 block on a card.
 *
 * @param repoCardId - RepoCard ID
 * @param drawnPlan - The plan the card shows
 * @returns As {@link approveV1Plan}
 *
 * @example
 * const result = await markV1Done('card-1', plan)
 */
export async function markV1Done(
  repoCardId: string,
  drawnPlan: V1Plan,
): Promise<ActionResult<V1Plan | null>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    changeDrawnV1PlanCore(supabase, claims.sub, repoCardId, drawnPlan, {
      type: 'markDone',
    }),
  )
}

/**
 * Take the v1 plan of a repository away, whatever its state. Called by the
 * item Clear v1 Plan of a card's menu.
 *
 * @param repoCardId - RepoCard ID
 * @param drawnPlan - The plan the card shows
 * @returns As {@link approveV1Plan}, with `data: null` on success
 *
 * @example
 * const result = await clearV1Plan('card-1', plan)
 */
export async function clearV1Plan(
  repoCardId: string,
  drawnPlan: V1Plan,
): Promise<ActionResult<V1Plan | null>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    changeDrawnV1PlanCore(supabase, claims.sub, repoCardId, drawnPlan, {
      type: 'clear',
    }),
  )
}

/**
 * Set which address the title of a repository's card opens. Called by the
 * button Save of the Set Website dialog.
 *
 * @param repoCardId - RepoCard ID
 * @param shownWebsites - The saved websites the dialog knew, the first one first
 * @param website - What was typed. Empty removes the first of them
 * @returns
 * - On success: `{ success: true, data: string[] }`, the saved addresses of
 *   the type Website: the title opens the first one
 * - When other websites are saved than the dialog knew:
 *   `{ success: false, error: string, errorCode: 'WEBSITE_CHANGED' }`
 * - On any other error: `{ success: false, error: string }`
 *
 * @example
 * const result = await setWebsite('card-1', [], 'https://pandabrew.laststance.io')
 */
export async function setWebsite(
  repoCardId: string,
  shownWebsites: string[],
  website: string,
): Promise<ActionResult<string[]>> {
  return withAuthResultRateLimit('projectInfo', async (supabase, claims) =>
    setWebsiteCore(supabase, claims.sub, repoCardId, shownWebsites, website),
  )
}
