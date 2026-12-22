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
 * An agent and the owner change a plan from different ends. An agent names
 * the approval it read. The card sends the plan it drew, with a press or with
 * the text and the state the owner chose, and a change is refused when that is
 * not the stored plan any more, so the owner never approves or replaces a plan
 * the card did not show.
 *
 * NOT a 'use server' module. `project-info.ts` calls it for the signed-in
 * user, and the MCP tools call it with the service-role client, where row
 * level security does not apply, so every query names the owner itself.
 *
 * @see docs/designs/GitBox v1完成トリアージ（Vigil統合）.md
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { match } from 'ts-pattern'

import {
  BOARD_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import type {
  V1Draft,
  V1Plan,
  V1PlanAction,
  V1PlanEdit,
  V1StateChoice,
} from '@/lib/models/domain'
import type { Database, TablesInsert } from '@/lib/supabase/types'
import { countV1StepsLeft } from '@/lib/utils/count-v1-steps-left'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'
import { isSameV1Text } from '@/lib/utils/is-same-v1-text'
import { readV1State } from '@/lib/utils/read-v1-state'
import { toV1StateChoice } from '@/lib/utils/to-v1-state-choice'
import {
  drawnV1PlanSchema,
  v1PlanEditSchema,
} from '@/lib/validations/project-info'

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
 * - `V1_PLAN_APPROVED`: the owner approved the plan, so no agent may rewrite
 *   or clear it, and it is not approved twice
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
    onApprovalRead(check.approvedAt, tickStep(check)),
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
    onApprovalRead(closing.approvedAt, closePlan(closing.releaseUrl)),
  )
}

/**
 * Make one change of a plan the owner pressed for on the card.
 *
 * Called by the Server Actions `approveV1Plan`, `checkV1Step`, `markV1Done`
 * and `clearV1Plan`. The plan the card drew is compared with the stored one
 * before the rule of the change, so a press on an out-of-date card always
 * gets the same answer, and the card fetches the plan that is stored.
 *
 * @param supabase - Client of the signed-in user.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param drawnPlan - The plan the card showed, as the browser sent it back.
 * @param action - What was pressed.
 * @returns The plan as stored after the change, `null` once it is cleared.
 * @throws {@link ActionUserError} with `V1_PLAN_CHANGED` when the card drew
 *   another plan, or without a code when other writes kept coming first; a
 *   plain `Error` for a payload that is no plan, a change the stored plan
 *   does not allow, and a database failure.
 * @example
 * await changeDrawnV1PlanCore(supabase, claims.sub, 'card-1', plan, { type: 'approve' })
 * // => { ...plan, approvedAt: '2026-12-26T09:00:00+00:00' }
 */
export async function changeDrawnV1PlanCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  drawnPlan: V1Plan,
  action: V1PlanAction,
): Promise<V1Plan | null> {
  // A signed-in browser can send anything. This is compared, never written
  const drawn = drawnV1PlanSchema.parse(drawnPlan)
  const change = await changeV1Plan(supabase, ownerId, cardId, (plan) =>
    plan && isSameV1Plan(plan, drawn)
      ? applyAction(plan, action)
      : { refusal: 'V1_PLAN_CHANGED' },
  )
  return toDrawnChangeResult(change)
}

/**
 * Write the text and the state the owner chose in the v1 plan dialog, in place
 * of the plan the card drew.
 *
 * Called by the Server Action `writeV1Plan`. Unlike an agent
 * ({@link writeV1DraftCore}) the owner may write over a plan in any state and
 * into any state; {@link rewritePlan} says which dates each state has. The
 * same text in the same state writes nothing, so saving without a change never
 * moves an approval or a done date.
 *
 * @param supabase - Client of the signed-in user.
 * @param ownerId - The user the card must belong to.
 * @param cardId - A card of the repository.
 * @param drawnPlan - The plan the card showed, `null` when it showed none, as
 *   the browser sent it back.
 * @param edit - What the owner typed and chose, as the browser sent it.
 * @returns The plan as stored after the write.
 * @throws {@link ActionUserError} with `V1_PLAN_CHANGED` when the card drew
 *   another plan, or without a code when other writes kept coming first; a
 *   plain `Error` for a payload that is no plan and a database failure.
 * @example
 * await writeDrawnV1PlanCore(supabase, claims.sub, 'card-1', null, {
 *   definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null, state: 'draft',
 * }) // => { definition: 'A user can sign in.', steps: [{ text: 'README.md exists', done: false }], approvedAt: null, ... }
 */
export async function writeDrawnV1PlanCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  cardId: string,
  drawnPlan: V1Plan | null,
  edit: V1PlanEdit,
): Promise<V1Plan | null> {
  // A signed-in browser can send anything. The first is only compared
  const drawn = drawnV1PlanSchema.nullable().parse(drawnPlan)
  const written = v1PlanEditSchema.parse(edit)
  const change = await changeV1Plan(supabase, ownerId, cardId, (plan) =>
    isSameV1Plan(plan, drawn)
      ? rewritePlan(plan, written)
      : { refusal: 'V1_PLAN_CHANGED' },
  )
  return toDrawnChangeResult(change)
}

/**
 * What a change asked for on the card answers: the stored plan, or the error
 * the card is told. Called by {@link changeDrawnV1PlanCore} and
 * {@link writeDrawnV1PlanCore}.
 */
function toDrawnChangeResult(change: V1PlanChange): V1Plan | null {
  if (change.outcome === 'stored') return change.plan
  if (change.outcome === 'conflict') {
    throw new ActionUserError('The v1 plan could not be saved. Try again.')
  }
  if (change.refusal === 'V1_PLAN_CHANGED') {
    throw new ActionUserError('The v1 plan has changed', 'V1_PLAN_CHANGED')
  }
  // The card offers no press its plan does not allow: a call of its own
  throw new Error(`V1 plan change refused: ${change.refusal}`)
}

/**
 * What a save of the v1 plan dialog makes of the plan the card drew. A step
 * keeps its done flag when the plan already had its text, and every step of a
 * done plan is done, which the table insists on
 * (`projectinfo_v1_done_is_complete`). Called by {@link writeDrawnV1PlanCore}.
 */
function rewritePlan(plan: V1Plan | null, edit: V1PlanEdit): V1PlanVerdict {
  // Nothing retyped and no other state chosen: the plan stays as it is
  if (
    plan &&
    isSameV1Text(plan, edit) &&
    toV1StateChoice(plan) === edit.state
  ) {
    return { next: plan }
  }
  const doneByText = new Map(
    plan?.steps.map((step) => [step.text, step.done]) ?? [],
  )
  return {
    next: {
      definition: edit.definition,
      steps: edit.steps.map((text) => ({
        text,
        done: edit.state === 'done' || (doneByText.get(text) ?? false),
      })),
      proofUrl: edit.proofUrl,
      ...stampState(plan, edit.state),
    },
  }
}

/**
 * The dates and the release link of a plan saved into a state.
 *
 * `approved` is a new approval every time, for a new text and for a reopened
 * plan: an agent names the approval it read, so one that read the plan from
 * before is refused, and a late repeat of `mark_v1_done` cannot close it
 * again. A plan that stays done keeps its dates and its release.
 */
function stampState(
  plan: V1Plan | null,
  state: V1StateChoice,
): Pick<V1Plan, 'approvedAt' | 'doneAt' | 'releaseUrl'> {
  const now = new Date().toISOString()
  return match(state)
    .with('draft', () => ({ approvedAt: null, doneAt: null, releaseUrl: null }))
    .with('approved', () => ({
      approvedAt: now,
      doneAt: null,
      releaseUrl: null,
    }))
    .with('done', () => ({
      approvedAt: plan?.approvedAt ?? now,
      doneAt: plan?.doneAt ?? now,
      releaseUrl: plan?.releaseUrl ?? null,
    }))
    .exhaustive()
}

/** What a press on the card makes of the plan the card drew. */
function applyAction(plan: V1Plan, action: V1PlanAction): V1PlanVerdict {
  return match(action)
    .with({ type: 'approve' }, (): V1PlanVerdict =>
      plan.approvedAt === null
        ? { next: { ...plan, approvedAt: new Date().toISOString() } }
        : { refusal: 'V1_PLAN_APPROVED' },
    )
    .with({ type: 'checkStep' }, (check) => tickStep(check)(plan))
    .with({ type: 'markDone' }, () => closePlan(null)(plan))
    .with({ type: 'clear' }, () => ({ next: null }))
    .exhaustive()
}

/** Ticks or unticks the step with that text, on an approved plan. */
function tickStep(check: { step: string; done: boolean }) {
  return (plan: V1Plan): V1PlanVerdict => {
    if (plan.approvedAt === null) return { refusal: 'V1_NOT_APPROVED' }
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
  }
}

/**
 * Marks an approved plan with nothing left as done. An agent brings the
 * closing release; the owner's own word needs none.
 */
function closePlan(releaseUrl: string | null) {
  return (plan: V1Plan): V1PlanVerdict => {
    if (plan.approvedAt === null) return { refusal: 'V1_NOT_APPROVED' }
    if (plan.doneAt !== null) return { next: plan }
    if (countV1StepsLeft(plan) > 0) return { refusal: 'V1_STEPS_LEFT' }
    return { next: { ...plan, releaseUrl, doneAt: new Date().toISOString() } }
  }
}

/** Agents write and clear drafts. A plan past that is the owner's. */
function isWritableByAgents(plan: V1Plan | null): boolean {
  const state = readV1State(plan)
  return state === 'none' || state === 'draft'
}

/**
 * Guards a change of an agent: it runs only on the plan whose approval the
 * agent read. A draft has no approval, and the change itself refuses it.
 */
function onApprovalRead(
  approvedAt: string,
  transition: (plan: V1Plan) => V1PlanVerdict,
): V1PlanTransition {
  return (plan) => {
    if (!plan) return { refusal: 'V1_NO_PLAN' }
    if (plan.approvedAt !== null && plan.approvedAt !== approvedAt) {
      return { refusal: 'V1_PLAN_CHANGED' }
    }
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
