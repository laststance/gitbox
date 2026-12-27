/**
 * Unit Tests: the rules of a v1 plan, and writes that meet other writes
 *
 * Who may change a plan and when, and what happens when another request
 * changes the same memory row between the read and the write. The MCP E2E
 * (`e2e/logged-in/mcp-api.spec.ts`) runs the same functions against the real
 * database, where a race cannot be arranged.
 *
 * @see src/lib/actions/v1-plan-core.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { toV1Plan } from '@/lib/actions/mappers'
import {
  changeDrawnV1PlanCore,
  checkV1StepCore,
  clearV1DraftCore,
  markV1DoneCore,
  writeDrawnV1PlanCore,
  writeV1DraftCore,
} from '@/lib/actions/v1-plan-core'
import { lookupRepositoryByGitHubId } from '@/lib/github/verify-repository-identity'
import type {
  V1Draft,
  V1Plan,
  V1PlanAction,
  V1PlanEdit,
  V1StateChoice,
} from '@/lib/models/domain'

import {
  createV1PlanDatabase,
  GITBOX_MEMORY,
  type StoredMemory,
} from '../v1-plan-database'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@/lib/github/verify-repository-identity', () => ({
  lookupRepositoryByGitHubId: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}))

const DRAFT: StoredMemory = {
  ...GITBOX_MEMORY,
  v1_definition: 'A user can sort repositories on a board.',
  v1_steps: [
    { text: 'README.md shows the install command', done: false },
    { text: 'pnpm test passes', done: false },
  ],
  v1_proof_url: 'https://github.com/laststance/gitbox/actions/runs/1',
}

/** Approved, with one of two steps left. */
const APPROVED: StoredMemory = {
  ...DRAFT,
  v1_steps: [
    { text: 'README.md shows the install command', done: true },
    { text: 'pnpm test passes', done: false },
  ],
  v1_approved_at: '2026-12-26T09:00:00+00:00',
}

/** Approved, with nothing left. */
const READY: StoredMemory = {
  ...APPROVED,
  v1_steps: [
    { text: 'README.md shows the install command', done: true },
    { text: 'pnpm test passes', done: true },
  ],
}

const DONE: StoredMemory = {
  ...READY,
  v1_release_url:
    'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
  v1_done_at: '2026-12-28T09:00:00+00:00',
}

const NEW_DRAFT = {
  definition: 'A user can share a board.',
  steps: ['docs/sharing.md exists'],
  proofUrl: null,
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T12:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('writing a draft', () => {
  test('gives a repository its first draft, with every step open and nothing approved', async () => {
    // Arrange: the card has a repository, and nothing is saved for it
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change).toEqual({
      outcome: 'stored',
      plan: {
        definition: 'A user can share a board.',
        steps: [{ text: 'docs/sharing.md exists', done: false }],
        proofUrl: null,
        releaseUrl: null,
        approvedAt: null,
        doneAt: null,
      },
    })
    expect(database.memory).toMatchObject({
      user_id: 'user-1',
      repo_owner: 'laststance',
      repo_name: 'gitbox',
      github_repo_id: 42,
      v1_definition: 'A user can share a board.',
      v1_approved_at: null,
    })
  })

  test('replaces the whole draft, the proof link included, and keeps the note', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act: the new draft has no proof link
    await writeV1DraftCore(supabase, 'user-1', 'card-1', NEW_DRAFT)

    // Assert
    expect(database.memory).toMatchObject({
      note: 'the note that must survive',
      v1_definition: 'A user can share a board.',
      v1_steps: [{ text: 'docs/sharing.md exists', done: false }],
      v1_proof_url: null,
    })
  })

  test('writes nothing when the same draft comes again', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const change = await writeV1DraftCore(supabase, 'user-1', 'card-1', {
      definition: 'A user can sort repositories on a board.',
      steps: ['README.md shows the install command', 'pnpm test passes'],
      proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
    })

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.writes).toBe(0)
  })

  test.each([
    { state: 'approved', memory: APPROVED },
    { state: 'ready', memory: READY },
    { state: 'done', memory: DONE },
  ])(
    'leaves an $state plan alone: drafting again never undoes an approval or a done date',
    async ({ memory }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const change = await writeV1DraftCore(
        supabase,
        'user-1',
        'card-1',
        NEW_DRAFT,
      )

      // Assert: the refusal carries the plan that stands in the way
      expect(change).toMatchObject({
        outcome: 'refused',
        refusal: 'V1_PLAN_APPROVED',
        plan: { definition: 'A user can sort repositories on a board.' },
      })
      expect(database.memory).toEqual(memory)
    },
  )

  test('an approval that lands while the draft is written stays', async () => {
    // Arrange: the owner approves between the read and the write
    let hasOwnerApproved = false
    const { supabase, database } = createV1PlanDatabase({
      memory: DRAFT,
      beforeWrite: (current) => {
        if (hasOwnerApproved) return
        hasOwnerApproved = true
        current.memory = {
          ...DRAFT,
          updated_at: '2026-12-22T00:30:00+00:00',
          v1_approved_at: '2026-12-26T09:00:00+00:00',
        }
      },
    })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change).toMatchObject({ refusal: 'V1_PLAN_APPROVED' })
    expect(database.memory).toMatchObject({
      v1_definition: 'A user can sort repositories on a board.',
      v1_approved_at: '2026-12-26T09:00:00+00:00',
    })
  })

  test('a note saved while the draft is written stays, and the draft is stored', async () => {
    // Arrange: one note save lands between the read and the write
    let isNoteSaved = false
    const { supabase, database } = createV1PlanDatabase({
      memory: DRAFT,
      beforeWrite: (current) => {
        if (isNoteSaved) return
        isNoteSaved = true
        current.memory = {
          ...DRAFT,
          note: 'typed meanwhile',
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.memory).toMatchObject({
      note: 'typed meanwhile',
      v1_definition: 'A user can share a board.',
    })
  })

  test('a row another request creates first gets the draft, and keeps what that request saved', async () => {
    // Arrange: nothing is saved when the plan is read, and a comment save
    // creates the row before the insert
    const { supabase, database } = createV1PlanDatabase({
      memory: null,
      beforeWrite: (current) => {
        current.memory ??= { ...GITBOX_MEMORY, note: 'saved first' }
      },
    })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.memory).toMatchObject({
      note: 'saved first',
      v1_definition: 'A user can share a board.',
    })
  })

  test('gives up after three lost rounds instead of writing over the others', async () => {
    // Arrange: every write finds the row changed
    let otherWrites = 0
    const { supabase, database } = createV1PlanDatabase({
      memory: DRAFT,
      beforeWrite: (current) => {
        otherWrites++
        current.memory = {
          ...DRAFT,
          updated_at: `2026-12-22T00:30:0${otherWrites}+00:00`,
        }
      },
    })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change).toEqual({ outcome: 'conflict' })
    expect(otherWrites).toBe(3)
    expect(database.memory?.v1_definition).toBe(
      'A user can sort repositories on a board.',
    )
  })

  test('writes a row that never got a version', async () => {
    // Arrange: `updated_at` may be null, which `=` never matches
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...DRAFT, updated_at: null },
    })

    // Act
    const change = await writeV1DraftCore(
      supabase,
      'user-1',
      'card-1',
      NEW_DRAFT,
    )

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.memory?.v1_definition).toBe('A user can share a board.')
  })

  test("says so when another repository's memory keeps the name, instead of asking for another try", async () => {
    // Arrange: GitHub does not say what repository 7 is called now
    vi.mocked(lookupRepositoryByGitHubId).mockResolvedValue({ outcome: 'gone' })
    const { supabase } = createV1PlanDatabase({
      memory: null,
      isNameTaken: true,
    })

    // Act
    const writing = writeV1DraftCore(supabase, 'user-1', 'card-1', NEW_DRAFT)

    // Assert
    await expect(writing).rejects.toMatchObject({
      message: 'Memory belongs to another repository',
      errorCode: 'MEMORY_NAME_TAKEN',
    })
  })

  test('finds no card for another user', async () => {
    // Arrange: the service role would read any row, so the owner is a filter
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const writing = writeV1DraftCore(supabase, 'user-2', 'card-1', NEW_DRAFT)

    // Assert
    await expect(writing).rejects.toMatchObject({
      message: 'Card not found',
      errorCode: 'CARD_NOT_FOUND',
    })
    expect(database.memory).toEqual(DRAFT)
  })

  test.each([
    { row: 'an existing row', memory: DRAFT },
    { row: 'a new row', memory: null },
  ])(
    'a write the database refuses is an error, for $row',
    async ({ memory }) => {
      // Arrange
      const { supabase } = createV1PlanDatabase({
        memory,
        writeError: { code: '23514', message: 'violates check constraint' },
      })

      // Act
      const writing = writeV1DraftCore(supabase, 'user-1', 'card-1', NEW_DRAFT)

      // Assert
      await expect(writing).rejects.toThrow('Failed to save project info')
    },
  )
})

describe('clearing a draft', () => {
  test('takes the whole plan away and keeps the note', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const change = await clearV1DraftCore(supabase, 'user-1', 'card-1')

    // Assert
    expect(change).toEqual({ outcome: 'stored', plan: null })
    expect(database.memory).toMatchObject({
      note: 'the note that must survive',
      v1_definition: null,
      v1_steps: [],
      v1_proof_url: null,
      v1_release_url: null,
      v1_approved_at: null,
      v1_done_at: null,
    })
  })

  test.each([
    { repository: 'without a plan', memory: GITBOX_MEMORY },
    { repository: 'nothing is saved for', memory: null },
  ])('changes nothing for a repository $repository', async ({ memory }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const change = await clearV1DraftCore(supabase, 'user-1', 'card-1')

    // Assert
    expect(change).toEqual({ outcome: 'stored', plan: null })
    expect(database.writes).toBe(0)
  })

  test.each([
    { state: 'approved', memory: APPROVED },
    { state: 'ready', memory: READY },
    { state: 'done', memory: DONE },
  ])('leaves an $state plan to the owner', async ({ memory }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const change = await clearV1DraftCore(supabase, 'user-1', 'card-1')

    // Assert
    expect(change).toMatchObject({ refusal: 'V1_PLAN_APPROVED' })
    expect(database.memory).toEqual(memory)
  })
})

describe('ticking a step', () => {
  test('ticks the step with that text and no other', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...DRAFT, v1_approved_at: '2026-12-26T09:00:00+00:00' },
    })

    // Act
    const change = await checkV1StepCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.memory?.v1_steps).toEqual([
      { text: 'README.md shows the install command', done: false },
      { text: 'pnpm test passes', done: true },
    ])
    expect(database.memory?.v1_approved_at).toBe('2026-12-26T09:00:00+00:00')
  })

  test('unticks a step of a plan that was ready', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: READY })

    // Act
    await checkV1StepCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: false,
    })

    // Assert
    expect(database.memory?.v1_steps).toEqual([
      { text: 'README.md shows the install command', done: true },
      { text: 'pnpm test passes', done: false },
    ])
  })

  test.each([
    {
      situation: 'the repository has no plan',
      memory: GITBOX_MEMORY,
      refusal: 'V1_NO_PLAN',
    },
    {
      situation: 'the plan is a draft',
      memory: DRAFT,
      refusal: 'V1_NOT_APPROVED',
    },
    {
      situation: 'the owner approved another plan since',
      memory: { ...APPROVED, v1_approved_at: '2026-12-27T09:00:00+00:00' },
      refusal: 'V1_PLAN_CHANGED',
    },
    {
      situation: 'no step has that text',
      memory: {
        ...APPROVED,
        v1_steps: [{ text: 'docs/sharing.md exists', done: false }],
      },
      refusal: 'V1_STEP_NOT_FOUND',
    },
    {
      situation: 'the plan is done',
      memory: DONE,
      refusal: 'V1_ALREADY_DONE',
    },
  ])('refuses with $refusal when $situation', async ({ memory, refusal }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const change = await checkV1StepCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert
    expect(change).toMatchObject({ outcome: 'refused', refusal })
    expect(database.memory).toEqual(memory)
  })

  test('never ticks a plan the owner put in place while the tick was written', async () => {
    // Arrange: between the read and the write the owner clears the plan and
    // approves another one that has a step of the same text
    let isPlanReplaced = false
    const { supabase, database } = createV1PlanDatabase({
      memory: APPROVED,
      beforeWrite: (current) => {
        if (isPlanReplaced) return
        isPlanReplaced = true
        current.memory = {
          ...APPROVED,
          updated_at: '2026-12-22T00:30:00+00:00',
          v1_definition: 'A user can share a board.',
          v1_steps: [{ text: 'pnpm test passes', done: false }],
          v1_approved_at: '2026-12-27T09:00:00+00:00',
        }
      },
    })

    // Act
    const change = await checkV1StepCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      step: 'pnpm test passes',
      done: true,
    })

    // Assert
    expect(change).toMatchObject({
      refusal: 'V1_PLAN_CHANGED',
      plan: { definition: 'A user can share a board.' },
    })
    expect(database.memory?.v1_steps).toEqual([
      { text: 'pnpm test passes', done: false },
    ])
  })
})

describe('marking v1 done', () => {
  test('stores the done date and the closing release of a plan with nothing left', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: READY })

    // Act
    const change = await markV1DoneCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(change.outcome).toBe('stored')
    expect(database.memory).toMatchObject({
      v1_release_url:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
      v1_done_at: '2026-12-28T12:00:00.000Z',
      v1_approved_at: '2026-12-26T09:00:00+00:00',
    })
  })

  test('keeps the first done date and release when the call is repeated', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DONE })

    // Act
    const change = await markV1DoneCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl: 'https://github.com/laststance/gitbox/releases/tag/other',
    })

    // Assert
    expect(change).toMatchObject({
      outcome: 'stored',
      plan: { doneAt: '2026-12-28T09:00:00+00:00' },
    })
    expect(database.memory).toEqual(DONE)
  })

  test.each([
    {
      situation: 'a step is left',
      memory: APPROVED,
      refusal: 'V1_STEPS_LEFT',
    },
    {
      situation: 'the plan is a draft',
      memory: { ...DRAFT, v1_steps: [] },
      refusal: 'V1_NOT_APPROVED',
    },
    {
      situation: 'the repository has no plan',
      memory: GITBOX_MEMORY,
      refusal: 'V1_NO_PLAN',
    },
    {
      situation: 'the owner approved another plan since',
      memory: { ...READY, v1_approved_at: '2026-12-27T09:00:00+00:00' },
      refusal: 'V1_PLAN_CHANGED',
    },
  ])('refuses with $refusal when $situation', async ({ memory, refusal }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const change = await markV1DoneCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(change).toMatchObject({ outcome: 'refused', refusal })
    expect(database.memory).toEqual(memory)
  })

  test('a step unticked while v1 is marked done keeps the repository open', async () => {
    // Arrange: the owner unticks a step between the read and the write
    let isStepUnticked = false
    const { supabase, database } = createV1PlanDatabase({
      memory: READY,
      beforeWrite: (current) => {
        if (isStepUnticked) return
        isStepUnticked = true
        current.memory = {
          ...APPROVED,
          updated_at: '2026-12-22T00:30:00+00:00',
        }
      },
    })

    // Act
    const change = await markV1DoneCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(change).toMatchObject({ refusal: 'V1_STEPS_LEFT' })
    expect(database.memory?.v1_done_at).toBeNull()
  })
})

/** The plan a card draws from a stored row. */
function drawnFrom(memory: StoredMemory): V1Plan {
  const plan = toV1Plan(memory)
  if (!plan) throw new Error('The row holds no plan')
  return plan
}

describe('a press on the card', () => {
  test('Approve turns the draft the card shows into an approved plan', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const plan = await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DRAFT),
      { type: 'approve' },
    )

    // Assert
    expect(plan).toEqual({
      ...drawnFrom(DRAFT),
      approvedAt: '2026-12-28T12:00:00.000Z',
    })
    expect(database.memory?.v1_approved_at).toBe('2026-12-28T12:00:00.000Z')
  })

  test('Approve keeps the steps that were done before the plan was edited', async () => {
    // Arrange: an edit took the approval back and left the first step done
    const edited = { ...APPROVED, v1_approved_at: null }
    const { supabase, database } = createV1PlanDatabase({ memory: edited })

    // Act
    await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(edited),
      { type: 'approve' },
    )

    // Assert
    expect(database.memory?.v1_steps).toEqual([
      { text: 'README.md shows the install command', done: true },
      { text: 'pnpm test passes', done: false },
    ])
    expect(database.memory?.v1_approved_at).toBe('2026-12-28T12:00:00.000Z')
  })

  test('a tick marks one step, and an untick opens it again', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    const ticked = await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(APPROVED),
      { type: 'checkStep', step: 'pnpm test passes', done: true },
    )
    if (!ticked) throw new Error('The plan is gone')
    await changeDrawnV1PlanCore(supabase, 'user-1', 'card-1', ticked, {
      type: 'checkStep',
      step: 'README.md shows the install command',
      done: false,
    })

    // Assert
    expect(database.memory?.v1_steps).toEqual([
      { text: 'README.md shows the install command', done: false },
      { text: 'pnpm test passes', done: true },
    ])
  })

  test("Mark v1 Done needs no release: it is the owner's own word", async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: READY })

    // Act
    await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(READY),
      { type: 'markDone' },
    )

    // Assert
    expect(database.memory).toMatchObject({
      v1_done_at: '2026-12-28T12:00:00.000Z',
      v1_release_url: null,
    })
  })

  test('Mark v1 Done on a plan that is done keeps the first done date and the release', async () => {
    // Arrange: an agent closed it with its release link
    const { supabase, database } = createV1PlanDatabase({ memory: DONE })

    // Act
    const plan = await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DONE),
      { type: 'markDone' },
    )

    // Assert
    expect(plan).toEqual(drawnFrom(DONE))
    expect(database.memory).toEqual(DONE)
  })

  test.each([
    { state: 'draft', memory: DRAFT },
    { state: 'approved', memory: APPROVED },
    { state: 'ready', memory: READY },
    { state: 'done', memory: DONE },
  ])(
    'Clear v1 Plan takes a plan away that is $state, and keeps the note',
    async ({ memory }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const plan = await changeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(memory),
        { type: 'clear' },
      )

      // Assert
      expect(plan).toBeNull()
      expect(database.memory).toMatchObject({
        note: 'the note that must survive',
        v1_definition: null,
        v1_steps: [],
        v1_proof_url: null,
        v1_release_url: null,
        v1_approved_at: null,
        v1_done_at: null,
      })
    },
  )

  test.each<{ press: string; action: V1PlanAction }>([
    { press: 'Approve', action: { type: 'approve' } },
    {
      press: 'a tick',
      action: { type: 'checkStep', step: 'pnpm test passes', done: true },
    },
    { press: 'Mark v1 Done', action: { type: 'markDone' } },
    { press: 'Clear v1 Plan', action: { type: 'clear' } },
  ])(
    '$press changes nothing when the card shows another plan than the stored one',
    async ({ action }) => {
      // Arrange: an agent rewrote one word of the draft since
      const rewritten = {
        ...DRAFT,
        v1_definition: 'A user can sort projects on a board.',
      }
      const { supabase, database } = createV1PlanDatabase({
        memory: rewritten,
      })

      // Act
      const pressing = changeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(DRAFT),
        action,
      )

      // Assert: the owner never approves a plan the card did not show
      await expect(pressing).rejects.toMatchObject({
        message: 'The v1 plan has changed',
        errorCode: 'V1_PLAN_CHANGED',
      })
      expect(database.memory).toEqual(rewritten)
    },
  )

  test('a plan that was cleared meanwhile is a plan that changed', async () => {
    // Arrange
    const { supabase } = createV1PlanDatabase({ memory: GITBOX_MEMORY })

    // Act
    const pressing = changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DRAFT),
      { type: 'approve' },
    )

    // Assert
    await expect(pressing).rejects.toMatchObject({
      errorCode: 'V1_PLAN_CHANGED',
    })
  })

  test('a comment saved a moment before is no reason to refuse', async () => {
    // Arrange: the comment moves the version of the row, not the plan
    const { supabase, database } = createV1PlanDatabase({
      memory: { ...DRAFT, updated_at: '2026-12-28T11:59:59+00:00' },
    })

    // Act
    await changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DRAFT),
      { type: 'approve' },
    )

    // Assert
    expect(database.memory?.v1_approved_at).not.toBeNull()
  })

  // The card offers none of these. A signed-in browser can still send them.
  test.each<{ call: string; memory: StoredMemory; action: V1PlanAction }>([
    {
      call: 'approve a plan twice',
      memory: APPROVED,
      action: { type: 'approve' },
    },
    {
      call: 'approve a plan that is ready',
      memory: READY,
      action: { type: 'approve' },
    },
    {
      call: 'approve a plan that is done',
      memory: DONE,
      action: { type: 'approve' },
    },
    {
      call: 'tick a draft',
      memory: DRAFT,
      action: { type: 'checkStep', step: 'pnpm test passes', done: true },
    },
    {
      call: 'mark a draft done',
      memory: DRAFT,
      action: { type: 'markDone' },
    },
    {
      call: 'mark a plan done that has a step left',
      memory: APPROVED,
      action: { type: 'markDone' },
    },
    {
      call: 'untick a step of a done plan',
      memory: DONE,
      action: { type: 'checkStep', step: 'pnpm test passes', done: false },
    },
  ])('refuses a call of its own to $call', async ({ memory, action }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const pressing = changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(memory),
      action,
    )

    // Assert
    await expect(pressing).rejects.toThrow('V1 plan change refused')
    expect(database.memory).toEqual(memory)
  })

  test('asks for another try when other writes keep coming first', async () => {
    // Arrange
    let otherWrites = 0
    const { supabase } = createV1PlanDatabase({
      memory: DRAFT,
      beforeWrite: (current) => {
        otherWrites++
        current.memory = { ...DRAFT, updated_at: `version ${otherWrites}` }
      },
    })

    // Act
    const pressing = changeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DRAFT),
      { type: 'approve' },
    )

    // Assert
    await expect(pressing).rejects.toThrow(
      'The v1 plan could not be saved. Try again.',
    )
  })
})

/** What the owner typed: one step of the stored plan, and one new one. */
const TYPED: V1PlanEdit = {
  definition: 'A user can sort and share a board.',
  steps: ['README.md shows the install command', 'docs/sharing.md exists'],
  proofUrl: null,
  state: 'draft',
}

/** The text of the stored plan, typed again without a change. */
const RETYPED: V1Draft = {
  definition: 'A user can sort repositories on a board.',
  steps: ['README.md shows the install command', 'pnpm test passes'],
  proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
}

describe('the owner writing a plan', () => {
  test.each([
    { repository: 'nothing is saved for', memory: null },
    { repository: 'with a note and no plan', memory: GITBOX_MEMORY },
  ])(
    'gives a repository $repository a draft with every step open',
    async ({ memory }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const plan = await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        null,
        TYPED,
      )

      // Assert
      expect(plan).toEqual({
        definition: 'A user can sort and share a board.',
        steps: [
          { text: 'README.md shows the install command', done: false },
          { text: 'docs/sharing.md exists', done: false },
        ],
        proofUrl: null,
        releaseUrl: null,
        approvedAt: null,
        doneAt: null,
      })
      expect(database.memory).toMatchObject({
        user_id: 'user-1',
        v1_definition: 'A user can sort and share a board.',
        v1_approved_at: null,
      })
    },
  )

  test('keeps the note of the repository', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({
      memory: GITBOX_MEMORY,
    })

    // Act
    await writeDrawnV1PlanCore(supabase, 'user-1', 'card-1', null, TYPED)

    // Assert
    expect(database.memory?.note).toBe('the note that must survive')
  })

  test('stores the text trimmed', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    await writeDrawnV1PlanCore(supabase, 'user-1', 'card-1', null, {
      definition: '  A user can sign in.\n',
      steps: [' README.md exists '],
      proofUrl: ' https://github.com/laststance/gitbox/actions/runs/2 ',
      state: 'draft',
    })

    // Assert
    expect(database.memory).toMatchObject({
      v1_definition: 'A user can sign in.',
      v1_steps: [{ text: 'README.md exists', done: false }],
      v1_proof_url: 'https://github.com/laststance/gitbox/actions/runs/2',
    })
  })

  test('rewrites a draft', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    await writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(DRAFT),
      TYPED,
    )

    // Assert
    expect(database.memory).toMatchObject({
      v1_definition: 'A user can sort and share a board.',
      v1_proof_url: null,
      v1_approved_at: null,
    })
  })

  // One row per state the owner chooses, from each state a plan can be in.
  // The text is the stored one, typed again.
  test.each<{
    from: string
    memory: StoredMemory
    state: V1StateChoice
    approvedAt: string | null
    doneAt: string | null
    releaseUrl: string | null
    done: boolean[]
  }>([
    {
      from: 'a draft',
      memory: DRAFT,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [false, false],
    },
    {
      from: 'a draft',
      memory: DRAFT,
      state: 'done',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'an approved plan',
      memory: APPROVED,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'an approved plan',
      memory: APPROVED,
      state: 'done',
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a ready plan',
      memory: READY,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a ready plan',
      memory: READY,
      state: 'done',
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a done plan',
      memory: DONE,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a done plan',
      memory: DONE,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [true, true],
    },
  ])(
    'saves $from with its text unchanged as $state',
    async ({ memory, state, approvedAt, doneAt, releaseUrl, done }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const plan = await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(memory),
        { ...RETYPED, state },
      )

      // Assert
      expect(plan).toEqual({
        ...RETYPED,
        steps: [
          { text: 'README.md shows the install command', done: done[0] },
          { text: 'pnpm test passes', done: done[1] },
        ],
        releaseUrl,
        approvedAt,
        doneAt,
      })
      expect(database.writes).toBe(1)
      expect(database.memory?.note).toBe('the note that must survive')
    },
  )

  // The same rows with a changed text: one step is kept, one is new
  test.each<{
    from: string
    memory: StoredMemory
    state: V1StateChoice
    approvedAt: string | null
    doneAt: string | null
    releaseUrl: string | null
    done: boolean[]
  }>([
    {
      from: 'a draft',
      memory: DRAFT,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [false, false],
    },
    {
      from: 'a draft',
      memory: DRAFT,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [false, false],
    },
    {
      from: 'a draft',
      memory: DRAFT,
      state: 'done',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'an approved plan',
      memory: APPROVED,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'an approved plan',
      memory: APPROVED,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'an approved plan',
      memory: APPROVED,
      state: 'done',
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a ready plan',
      memory: READY,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'a ready plan',
      memory: READY,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'a ready plan',
      memory: READY,
      state: 'done',
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T12:00:00.000Z',
      releaseUrl: null,
      done: [true, true],
    },
    {
      from: 'a done plan',
      memory: DONE,
      state: 'draft',
      approvedAt: null,
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      from: 'a done plan',
      memory: DONE,
      state: 'approved',
      approvedAt: '2026-12-28T12:00:00.000Z',
      doneAt: null,
      releaseUrl: null,
      done: [true, false],
    },
    {
      // Its dates and its release stay: only the text is corrected
      from: 'a done plan',
      memory: DONE,
      state: 'done',
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
      done: [true, true],
    },
  ])(
    'saves $from with a changed text as $state',
    async ({ memory, state, approvedAt, doneAt, releaseUrl, done }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const plan = await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(memory),
        { ...TYPED, state },
      )

      // Assert
      expect(plan).toEqual({
        definition: 'A user can sort and share a board.',
        steps: [
          { text: 'README.md shows the install command', done: done[0] },
          { text: 'docs/sharing.md exists', done: done[1] },
        ],
        proofUrl: null,
        releaseUrl,
        approvedAt,
        doneAt,
      })
      expect(database.memory?.note).toBe('the note that must survive')
    },
  )

  test.each<{ state: V1StateChoice; approvedAt: string | null; done: boolean }>(
    [
      { state: 'draft', approvedAt: null, done: false },
      {
        state: 'approved',
        approvedAt: '2026-12-28T12:00:00.000Z',
        done: false,
      },
      { state: 'done', approvedAt: '2026-12-28T12:00:00.000Z', done: true },
    ],
  )(
    'writes a first plan straight into the state $state',
    async ({ state, approvedAt, done }) => {
      // Arrange
      const { supabase } = createV1PlanDatabase({ memory: null })

      // Act
      const plan = await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        null,
        { ...TYPED, state },
      )

      // Assert
      expect(plan?.approvedAt).toBe(approvedAt)
      expect(plan?.doneAt).toBe(state === 'done' ? approvedAt : null)
      expect(plan?.steps.map((step) => step.done)).toEqual([done, done])
    },
  )

  test.each([
    { plan: 'an approved plan', memory: APPROVED },
    { plan: 'a done plan', memory: DONE },
  ])(
    'refuses an agent that read the approval from before $plan was approved again',
    async ({ memory }) => {
      // Arrange: the owner saves the plan as approved with another text
      const { supabase, database } = createV1PlanDatabase({ memory })
      await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(memory),
        { ...TYPED, state: 'approved' },
      )

      // Act: the agent still names the approval it read
      const change = await checkV1StepCore(supabase, 'user-1', 'card-1', {
        approvedAt: '2026-12-26T09:00:00+00:00',
        step: 'docs/sharing.md exists',
        done: true,
      })

      // Assert
      expect(change).toMatchObject({
        outcome: 'refused',
        refusal: 'V1_PLAN_CHANGED',
      })
      expect(database.memory?.v1_steps[1]?.done).toBe(false)
    },
  )

  test('a late repeat of mark_v1_done cannot close a plan the owner reopened', async () => {
    // Arrange: the owner reopens a done plan without touching its text
    const { supabase, database } = createV1PlanDatabase({ memory: DONE })
    await writeDrawnV1PlanCore(supabase, 'user-1', 'card-1', drawnFrom(DONE), {
      ...RETYPED,
      state: 'approved',
    })

    // Act: the call that closed it arrives once more
    const change = await markV1DoneCore(supabase, 'user-1', 'card-1', {
      approvedAt: '2026-12-26T09:00:00+00:00',
      releaseUrl:
        'https://github.com/laststance/gitbox/releases/tag/2026.12.28',
    })

    // Assert
    expect(change).toMatchObject({
      outcome: 'refused',
      refusal: 'V1_PLAN_CHANGED',
    })
    expect(database.memory?.v1_done_at).toBeNull()
  })

  test('keeps a step that was done when its text stays, and opens a new one', async () => {
    // Arrange: the first step of the approved plan is done, the second is not
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act: the steps change places, and one is retyped
    await writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(APPROVED),
      {
        ...TYPED,
        steps: [
          'docs/sharing.md exists',
          'README.md shows the install command',
        ],
      },
    )

    // Assert
    expect(database.memory?.v1_steps).toEqual([
      { text: 'docs/sharing.md exists', done: false },
      { text: 'README.md shows the install command', done: true },
    ])
  })

  test.each<{ from: string; memory: StoredMemory; state: V1StateChoice }>([
    { from: 'a draft', memory: DRAFT, state: 'draft' },
    { from: 'an approved plan', memory: APPROVED, state: 'approved' },
    { from: 'a ready plan', memory: READY, state: 'approved' },
    { from: 'a done plan', memory: DONE, state: 'done' },
  ])(
    'writes nothing when $from is saved as $state with its text unchanged',
    async ({ memory, state }) => {
      // Arrange
      const { supabase, database } = createV1PlanDatabase({ memory })

      // Act
      const plan = await writeDrawnV1PlanCore(
        supabase,
        'user-1',
        'card-1',
        drawnFrom(memory),
        { ...RETYPED, state },
      )

      // Assert
      expect(plan).toEqual(drawnFrom(memory))
      expect(database.writes).toBe(0)
      expect(database.memory).toEqual(memory)
    },
  )

  test('takes the same steps in another order as a change', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: APPROVED })

    // Act
    await writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawnFrom(APPROVED),
      {
        ...RETYPED,
        steps: ['pnpm test passes', 'README.md shows the install command'],
        state: 'approved',
      },
    )

    // Assert: a new approval of the new order
    expect(database.memory?.v1_approved_at).toBe('2026-12-28T12:00:00.000Z')
  })

  test.each([
    {
      situation: 'the card shows the plan from before an agent rewrote it',
      memory: { ...DRAFT, v1_definition: 'A user can sort projects.' },
      drawn: drawnFrom(DRAFT),
    },
    {
      situation: 'the card shows no plan and one is stored by now',
      memory: APPROVED,
      drawn: null,
    },
    {
      situation: 'the card shows a plan that was cleared meanwhile',
      memory: GITBOX_MEMORY,
      drawn: drawnFrom(DRAFT),
    },
  ])('writes nothing when $situation', async ({ memory, drawn }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory })

    // Act
    const writing = writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawn,
      TYPED,
    )

    // Assert
    await expect(writing).rejects.toMatchObject({
      message: 'The v1 plan has changed',
      errorCode: 'V1_PLAN_CHANGED',
    })
    expect(database.memory).toEqual(memory)
  })

  test('does not write over a plan an agent stored while the save was on its way', async () => {
    // Arrange: nothing is saved when the plan is read
    const { supabase, database } = createV1PlanDatabase({
      memory: null,
      beforeWrite: (current) => {
        current.memory ??= DRAFT
      },
    })

    // Act
    const writing = writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      null,
      TYPED,
    )

    // Assert
    await expect(writing).rejects.toMatchObject({
      errorCode: 'V1_PLAN_CHANGED',
    })
    expect(database.memory).toEqual(DRAFT)
  })

  // The dialog sends none of these. A signed-in browser can.
  test.each<{ call: string; drawn: V1Plan | null; draft: V1PlanEdit }>([
    {
      call: 'a plan without steps and without a proof link',
      drawn: null,
      draft: { ...TYPED, steps: [] },
    },
    {
      call: 'an empty definition',
      drawn: null,
      draft: { ...TYPED, definition: '   ' },
    },
    {
      call: 'four steps',
      drawn: null,
      draft: { ...TYPED, steps: ['one', 'two', 'three', 'four'] },
    },
    {
      call: 'a proof link that is not https',
      drawn: null,
      draft: { ...TYPED, proofUrl: 'javascript:alert(1)' },
    },
    {
      call: 'a state that is none of the three',
      drawn: null,
      // Cast on purpose: a browser can send any string
      draft: { ...TYPED, state: 'ready' as V1StateChoice },
    },
    {
      call: 'a plan marked done without steps and without a proof link',
      drawn: null,
      draft: { ...TYPED, steps: [], state: 'done' },
    },
    {
      call: 'a drawn plan that is no plan',
      // Cast on purpose: a browser can send any shape
      drawn: { definition: 'A user can sign in.' } as unknown as V1Plan,
      draft: TYPED,
    },
  ])('refuses $call and writes nothing', async ({ drawn, draft }) => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: null })

    // Act
    const writing = writeDrawnV1PlanCore(
      supabase,
      'user-1',
      'card-1',
      drawn,
      draft,
    )

    // Assert
    await expect(writing).rejects.toThrow()
    expect(database.writes).toBe(0)
  })

  test('finds no card for another user', async () => {
    // Arrange
    const { supabase, database } = createV1PlanDatabase({ memory: DRAFT })

    // Act
    const writing = writeDrawnV1PlanCore(
      supabase,
      'user-2',
      'card-1',
      drawnFrom(DRAFT),
      TYPED,
    )

    // Assert
    await expect(writing).rejects.toMatchObject({
      errorCode: 'CARD_NOT_FOUND',
    })
    expect(database.memory).toEqual(DRAFT)
  })
})
