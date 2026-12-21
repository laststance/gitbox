/**
 * V1 Plan Core Logic
 *
 * Every change of a repository's v1 plan: its v1 definition (one sentence),
 * at most three steps, two links and two dates. The plan is kept on
 * `projectinfo`, so it belongs to the user and the repository and stays when
 * the card goes.
 *
 * Two parts. A transition is a pure function: it takes the stored plan and
 * answers the plan to store, or why the change is refused.
 * {@link changeV1Plan} does the reading and the writing around it, and writes
 * only while the row still is the one the transition was given. A step ticked
 * on a plan that was rewritten meanwhile is therefore never written over it.
 *
 * NOT a 'use server' module. The MCP tools call it with the service-role
 * client, where row level security does not apply, so every query names the
 * owner itself.
 *
 * @see docs/designs/GitBox v1完成トリアージ（Vigil統合）.md
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import {
  BOARD_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import type { V1Plan } from '@/lib/models/domain'
import type { Database, TablesInsert } from '@/lib/supabase/types'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'
import { readV1State } from '@/lib/utils/read-v1-state'

import { toV1Plan } from './mappers'
import {
  MEMORY_WRITE_MAX_ATTEMPTS,
  updateMemoryIfUnchanged,
  type MemoryVersion,
} from './project-info-core'
import { isUniqueViolation } from './repo-card-duplicates'
import { ActionUserError } from './types'

/**
 * Why a change of a v1 plan was refused.
 *
 * - `V1_PLAN_APPROVED`: the owner approved the plan, so it is not a draft
 *   anyone may rewrite or clear
 * - `V1_NO_PLAN`: the repository has no plan
 * - `V1_NOT_APPROVED`: the plan is a draft
 * - `V1_PLAN_CHANGED`: the caller read another plan than the stored one
 * - `V1_STEP_NOT_FOUND`: no step has that text
 * - `V1_ALREADY_DONE`: the plan is done
 * - `V1_STEPS_LEFT`: steps are left
 */
export type V1PlanRefusal =
  | 'V1_PLAN_APPROVED'
  | 'V1_NO_PLAN'
  | 'V1_NOT_APPROVED'
  | 'V1_PLAN_CHANGED'
  | 'V1_STEP_NOT_FOUND'
  | 'V1_ALREADY_DONE'
  | 'V1_STEPS_LEFT'

/** The plan to store (`null` clears it), or why the change is refused. */
type V1PlanVerdict = { next: V1Plan | null } | { refusal: V1PlanRefusal }

/** What a change makes of the plan it finds. The same plan changes nothing. */
type V1PlanTransition = (plan: V1Plan | null) => V1PlanVerdict

/**
 * What became of a change.
 *
 * - `stored`: `plan` is the plan as the database holds it now
 * - `refused`: nothing was written; `plan` is the stored plan the change was
 *   refused for
 * - `conflict`: other writes came first {@link MEMORY_WRITE_MAX_ATTEMPTS}
 *   times; nothing was written and the call can be made again
 */
export type V1PlanChange =
  | { outcome: 'stored'; plan: V1Plan | null }
  | { outcome: 'refused'; refusal: V1PlanRefusal; plan: V1Plan | null }
  | { outcome: 'conflict' }

/** What an agent writes: the definition, the texts of the steps, the proof. */
export interface V1Draft {
  definition: string
  steps: string[]
  proofUrl: string | null
}

/** The card's repository and what is saved for it. */
interface CardMemory {
  repository: Pick<
    TablesInsert<'projectinfo'>,
    'repo_owner' | 'repo_name' | 'github_repo_id'
  >
  /** `null` while nothing is saved for the repository. */
  memory: MemoryVersion | null
  plan: V1Plan | null
}

/**
 * Write the plan of a repository as a draft, in place of the draft it has.
 *
 * Called by the MCP tool `set_v1_definition`. Every step starts not done. A
 * plan the owner approved is refused, so an agent that drafts again never
 * undoes an approval or a done date.
 *
 * @param supabase - Client scoped to the caller.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param draft - The plan, already validated and trimmed.
 * @returns The {@link V1PlanChange}; refused with `V1_PLAN_APPROVED`.
 * @throws {@link ActionUserError} when the card is gone or the name belongs to
 *   another repository's memory; a plain `Error` when the database fails.
 * @example
 * await writeV1DraftCore(supabase, 'user-1', 'card-1', {
 *   definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null,
 * })
 */
export async function writeV1DraftCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  draft: V1Draft,
): Promise<V1PlanChange> {
  return changeV1Plan(supabase, ownerId, cardId, (plan) =>
    isWritableByAgents(plan)
      ? {
          next: {
            definition: draft.definition,
            steps: draft.steps.map((text) => ({ text, done: false })),
            proofUrl: draft.proofUrl,
            releaseUrl: null,
            approvedAt: null,
            doneAt: null,
          },
        }
      : { refusal: 'V1_PLAN_APPROVED' },
  )
}

/**
 * Take the draft of a repository away. A repository without a plan stays as
 * it is, so a repeated call is harmless.
 *
 * Called by the MCP tool `set_v1_definition` with `definition: null`.
 *
 * @param supabase - Client scoped to the caller.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @returns The {@link V1PlanChange}; refused with `V1_PLAN_APPROVED`.
 * @throws As {@link writeV1DraftCore}.
 * @example
 * await clearV1DraftCore(supabase, 'user-1', 'card-1') // => { outcome: 'stored', plan: null }
 */
export async function clearV1DraftCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
): Promise<V1PlanChange> {
  return changeV1Plan(supabase, ownerId, cardId, (plan) =>
    isWritableByAgents(plan) ? { next: null } : { refusal: 'V1_PLAN_APPROVED' },
  )
}

/**
 * Tick or untick a step of the plan an agent works on.
 *
 * Called by the MCP tool `check_v1_step`. The agent names the approval it
 * read, so it cannot tick a step of a plan the owner has put in its place
 * since.
 *
 * @param supabase - Client scoped to the caller.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param check.approvedAt - The approval of the plan the agent read.
 * @param check.step - The text of the step.
 * @param check.done - Whether the step is done.
 * @returns The {@link V1PlanChange}; refused with `V1_NO_PLAN`,
 *   `V1_NOT_APPROVED`, `V1_PLAN_CHANGED`, `V1_ALREADY_DONE` or
 *   `V1_STEP_NOT_FOUND`.
 * @throws As {@link writeV1DraftCore}.
 * @example
 * await checkV1StepCore(supabase, 'user-1', 'card-1', {
 *   approvedAt: '2026-12-26T09:00:00+00:00', step: 'README.md exists', done: true,
 * })
 */
export async function checkV1StepCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  check: { approvedAt: string; step: string; done: boolean },
): Promise<V1PlanChange> {
  return changeV1Plan(
    supabase,
    ownerId,
    cardId,
    onApprovedPlan(check.approvedAt, (plan) => {
      if (plan.doneAt !== null) return { refusal: 'V1_ALREADY_DONE' }
      if (!plan.steps.some((step) => step.text === check.step)) {
        return { refusal: 'V1_STEP_NOT_FOUND' }
      }
      return {
        next: {
          ...plan,
          steps: plan.steps.map((step) =>
            step.text === check.step ? { ...step, done: check.done } : step,
          ),
        },
      }
    }),
  )
}

/**
 * Mark a repository v1 done, with the release that closes it.
 *
 * Called by the MCP tool `mark_v1_done`. A plan that is done stays as it is,
 * so a repeated call is harmless.
 *
 * @param supabase - Client scoped to the caller.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param closing.approvedAt - The approval of the plan the agent read.
 * @param closing.releaseUrl - Link to the closing release, already validated.
 * @returns The {@link V1PlanChange}; refused with `V1_NO_PLAN`,
 *   `V1_NOT_APPROVED`, `V1_PLAN_CHANGED` or `V1_STEPS_LEFT`.
 * @throws As {@link writeV1DraftCore}.
 * @example
 * await markV1DoneCore(supabase, 'user-1', 'card-1', {
 *   approvedAt: '2026-12-26T09:00:00+00:00',
 *   releaseUrl: 'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
 * })
 */
export async function markV1DoneCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  closing: { approvedAt: string; releaseUrl: string },
): Promise<V1PlanChange> {
  return changeV1Plan(
    supabase,
    ownerId,
    cardId,
    onApprovedPlan(closing.approvedAt, (plan) => {
      if (plan.doneAt !== null) return { next: plan }
      if (countV1StepsLeft(plan) > 0) return { refusal: 'V1_STEPS_LEFT' }
      return {
        next: {
          ...plan,
          releaseUrl: closing.releaseUrl,
          doneAt: new Date().toISOString(),
        },
      }
    }),
  )
}

/** Agents write and clear drafts. A plan past that is the owner's. */
function isWritableByAgents(plan: V1Plan | null): boolean {
  const state = readV1State(plan)
  return state === 'none' || state === 'draft'
}

/**
 * Guards a transition of an agent: it runs only on an approved plan, and only
 * on the one the agent read.
 */
function onApprovedPlan(
  approvedAt: string,
  transition: (plan: V1Plan) => V1PlanVerdict,
): V1PlanTransition {
  return (plan) => {
    if (!plan) return { refusal: 'V1_NO_PLAN' }
    if (plan.approvedAt === null) return { refusal: 'V1_NOT_APPROVED' }
    if (plan.approvedAt !== approvedAt) return { refusal: 'V1_PLAN_CHANGED' }
    return transition(plan)
  }
}

/**
 * Reads the plan, asks the transition what to make of it, and stores that
 * only while the row is unchanged. Reads and asks again when another write
 * came first.
 */
async function changeV1Plan(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  transition: V1PlanTransition,
): Promise<V1PlanChange> {
  let refusedInserts = 0

  for (let attempt = 0; attempt < MEMORY_WRITE_MAX_ATTEMPTS; attempt++) {
    const { repository, memory, plan } = await readCardMemory(
      supabase,
      ownerId,
      cardId,
    )
    const verdict = transition(plan)
    if ('refusal' in verdict) {
      return { outcome: 'refused', refusal: verdict.refusal, plan }
    }
    // The same plan again: a repeated call moves no version
    if (isSameV1Plan(plan, verdict.next)) return { outcome: 'stored', plan }

    if (memory) {
      const { written, error } = await updateMemoryIfUnchanged(
        supabase,
        ownerId,
        memory,
        toV1Columns(verdict.next),
      )
      if (error) {
        throw new Error('Failed to save the v1 plan', { cause: error })
      }
      if (written) return { outcome: 'stored', plan: toV1Plan(written) }
      continue
    }

    // Nothing is saved yet. A plain insert, because the upsert of
    // writeRepositoryMemory would write over a row made meanwhile.
    const { data: created, error } = await supabase
      .from('projectinfo')
      .insert({
        ...repository,
        // The service role has no auth.uid() to fill the column with
        user_id: ownerId,
        ...toV1Columns(verdict.next),
      })
      .select(V1_PLAN_COLUMNS)
      .single()
    if (!error) return { outcome: 'stored', plan: toV1Plan(created) }
    if (!isUniqueViolation(error)) {
      throw new Error('Failed to save the v1 plan', { cause: error })
    }
    // A row holds the name. The next read shows it when it is this
    // repository's. When the card still sees none, the row carries another
    // repository's GitHub id, and no further try would change that.
    refusedInserts++
    if (refusedInserts > 1) {
      throw new ActionUserError('Memory belongs to another repository')
    }
  }

  return { outcome: 'conflict' }
}

/** Reads the repository of a card of the owner, and the plan saved for it. */
async function readCardMemory(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
): Promise<CardMemory> {
  const { data: card, error } = await supabase
    .from('repocard')
    .select(
      `repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}!inner(), projectinfo(id, updated_at, ${V1_PLAN_COLUMNS})`,
    )
    .eq('id', cardId)
    .eq('board.user_id', ownerId)
    .maybeSingle()

  if (error) throw new Error('Failed to read the v1 plan', { cause: error })
  if (!card) throw new ActionUserError('Card not found', 'CARD_NOT_FOUND')

  return {
    repository: {
      repo_owner: card.repo_owner,
      repo_name: card.repo_name,
      // Without a confirmed id the column is left out, not set to null
      ...(typeof card.github_repo_id === 'number'
        ? { github_repo_id: card.github_repo_id }
        : {}),
    },
    memory: card.projectinfo && {
      id: card.projectinfo.id,
      updatedAt: card.projectinfo.updated_at,
    },
    plan: toV1Plan(card.projectinfo),
  }
}

/** The six columns that hold a plan. No plan sets every one of them back. */
function toV1Columns(plan: V1Plan | null) {
  return {
    v1_definition: plan?.definition ?? null,
    // Plain literals so the steps satisfy the `Json` column type
    v1_steps: (plan?.steps ?? []).map(({ text, done }) => ({ text, done })),
    v1_proof_url: plan?.proofUrl ?? null,
    v1_release_url: plan?.releaseUrl ?? null,
    v1_approved_at: plan?.approvedAt ?? null,
    v1_done_at: plan?.doneAt ?? null,
  }
}
