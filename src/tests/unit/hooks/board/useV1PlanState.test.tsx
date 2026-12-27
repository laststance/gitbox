/**
 * Unit Tests: the changes the owner makes to a v1 plan, and what the card shows
 *
 * A card can be out of date: an agent writes plans through MCP while the board
 * is open. The hook sends the plan the card showed, takes the plan the server
 * answers, and has the board fetched when the two no longer agree. A press on
 * the card and a save of the v1 plan dialog go the same way. Each test holds
 * the Server Action and answers it when "the server answers".
 *
 * @see src/hooks/board/useV1PlanState.ts
 */

import { configureStore } from '@reduxjs/toolkit'
import * as Sentry from '@sentry/nextjs'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { V1PlanSaveOutcome } from '@/hooks/board/useV1PlanForm'
import { useV1PlanState } from '@/hooks/board/useV1PlanState'
import {
  approveV1Plan,
  checkV1Step,
  clearV1Plan,
  markV1Done,
  writeV1Plan,
} from '@/lib/actions/project-info'
import type { ActionResult } from '@/lib/actions/types'
import type { V1Plan, V1PlanEdit } from '@/lib/models/domain'
import boardSyncReducer from '@/lib/redux/slices/boardSyncSlice'

vi.mock('@/lib/actions/project-info', () => ({
  approveV1Plan: vi.fn(),
  checkV1Step: vi.fn(),
  markV1Done: vi.fn(),
  clearV1Plan: vi.fn(),
  writeV1Plan: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}))

const DRAFT: V1Plan = {
  definition: 'A user can sort repositories on a board.',
  steps: [
    { text: 'README.md exists', done: false },
    { text: 'pnpm test passes', done: false },
  ],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const APPROVED: V1Plan = { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' }

/** The approved plan with its first step ticked. */
const ONE_TICKED: V1Plan = {
  ...APPROVED,
  steps: [
    { text: 'README.md exists', done: true },
    { text: 'pnpm test passes', done: false },
  ],
}

type PlanAnswer = ActionResult<V1Plan | null>
type PlansByCard = Record<string, V1Plan | null>

/** Holds the next call of an action until the test answers it. */
function holdAnswer(action: typeof approveV1Plan | typeof writeV1Plan): {
  answer: (result: PlanAnswer) => void
  breakOff: (error: Error) => void
} {
  let answer = (_result: PlanAnswer): void => undefined
  let breakOff = (_error: Error): void => undefined
  vi.mocked(action).mockReturnValueOnce(
    new Promise<PlanAnswer>((resolve, reject) => {
      answer = resolve
      breakOff = reject
    }),
  )
  return {
    answer: (result): void => answer(result),
    breakOff: (error): void => breakOff(error),
  }
}

/** The hook on a board of its own store, with the plans the page was sent with. */
function renderPlans(initialV1Plans: PlansByCard) {
  const store = configureStore({ reducer: { boardSync: boardSyncReducer } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  const initialProps: {
    initialV1Plans: PlansByCard
    fetchedV1Plans: PlansByCard | null
  } = { initialV1Plans, fetchedV1Plans: null }
  const hook = renderHook((props) => useV1PlanState(props), {
    wrapper,
    initialProps,
  })
  return {
    store,
    current: () => hook.result.current,
    /** A fetch of the board was applied. */
    applyFetch: (fetchedV1Plans: PlansByCard): void =>
      hook.rerender({ initialV1Plans, fetchedV1Plans }),
  }
}

describe('useV1PlanState', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  test('sends the plan the card shows, and the next press sends the plan the server answered', async () => {
    // Arrange
    const { current } = renderPlans({ 'card-1': DRAFT })
    vi.mocked(approveV1Plan).mockResolvedValue({
      success: true,
      data: APPROVED,
    })
    vi.mocked(checkV1Step).mockResolvedValue({ success: true, data: APPROVED })

    // Act
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'approve' }),
    )
    await act(async () =>
      current().handleV1PlanAction('card-1', {
        type: 'checkStep',
        step: 'README.md exists',
        done: true,
      }),
    )

    // Assert
    expect(approveV1Plan).toHaveBeenCalledWith('card-1', DRAFT)
    expect(current().v1Plans['card-1']).toEqual(APPROVED)
    expect(checkV1Step).toHaveBeenCalledWith(
      'card-1',
      APPROVED,
      'README.md exists',
      true,
    )
  })

  test('takes the plan off the card once it is cleared', async () => {
    // Arrange
    const { current } = renderPlans({ 'card-1': APPROVED })
    vi.mocked(clearV1Plan).mockResolvedValue({ success: true, data: null })

    // Act
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'clear' }),
    )

    // Assert
    expect(clearV1Plan).toHaveBeenCalledWith('card-1', APPROVED)
    expect(current().v1Plans['card-1']).toBeNull()
  })

  test('sends one change of a card at a time, and leaves the other cards free', async () => {
    // Arrange: Approve is on its way
    const { current } = renderPlans({ 'card-1': DRAFT, 'card-2': APPROVED })
    const { answer } = holdAnswer(approveV1Plan)
    act(() => {
      void current().handleV1PlanAction('card-1', { type: 'approve' })
    })
    expect([...current().pendingV1PlanCardIds]).toEqual(['card-1'])

    // Act: a second press on the same card, and one on another card
    vi.mocked(markV1Done).mockResolvedValue({ success: true, data: APPROVED })
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'clear' }),
    )
    await act(async () =>
      current().handleV1PlanAction('card-2', { type: 'markDone' }),
    )

    // Assert
    expect(clearV1Plan).not.toHaveBeenCalled()
    expect(markV1Done).toHaveBeenCalledTimes(1)

    // The answer frees the card again
    await act(async () => answer({ success: true, data: APPROVED }))
    expect(current().pendingV1PlanCardIds.size).toBe(0)
  })

  test('has the board fetched when the plan changed meanwhile, and shows what that fetch brings', async () => {
    // Arrange: the owner approved here. Elsewhere the plan was cleared, and an
    // agent wrote the first draft again, word for word
    const { store, current, applyFetch } = renderPlans({ 'card-1': DRAFT })
    vi.mocked(approveV1Plan).mockResolvedValue({
      success: true,
      data: APPROVED,
    })
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'approve' }),
    )
    vi.mocked(markV1Done).mockResolvedValue({
      success: false,
      error: 'The v1 plan has changed',
      errorCode: 'V1_PLAN_CHANGED',
    })

    // Act
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'markDone' }),
    )

    // Assert: it says so and asks for the board
    expect(toast.warning).toHaveBeenCalledWith('The v1 plan has changed', {
      description: 'Nothing was saved. The card loads the current plan.',
    })
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)

    // The fetched draft is the one the page was sent with, and is shown
    applyFetch({ 'card-1': DRAFT })
    expect(current().v1Plans['card-1']).toEqual(DRAFT)
  })

  // Issue #353: the fetched plan is the one the page was sent with, and was
  // taken for a read from before the tick
  test('shows the stored plan when the answer to an untick was lost and the board is fetched', async () => {
    // Arrange: a tick was saved, its untick was stored without an answer
    vi.useFakeTimers()
    const { current, applyFetch } = renderPlans({ 'card-1': APPROVED })
    vi.mocked(checkV1Step).mockResolvedValueOnce({
      success: true,
      data: ONE_TICKED,
    })
    await act(async () =>
      current().handleV1PlanAction('card-1', {
        type: 'checkStep',
        step: 'README.md exists',
        done: true,
      }),
    )
    vi.mocked(checkV1Step).mockReturnValueOnce(new Promise(() => undefined))
    act(() => {
      void current().handleV1PlanAction('card-1', {
        type: 'checkStep',
        step: 'README.md exists',
        done: false,
      })
    })
    await act(async () => vi.advanceTimersByTimeAsync(15_000))
    const shownBeforeTheFetch = current().v1Plans['card-1']

    // Act
    applyFetch({ 'card-1': APPROVED })

    // Assert
    expect(shownBeforeTheFetch).toEqual(ONE_TICKED)
    expect(current().v1Plans['card-1']).toEqual(APPROVED)
  })

  test('shows a plan an agent wrote, and takes one off that was cleared, when the board is fetched', () => {
    // Arrange
    const { current, applyFetch } = renderPlans({
      'card-1': null,
      'card-2': DRAFT,
    })

    // Act
    applyFetch({ 'card-1': DRAFT, 'card-2': null })

    // Assert
    expect(current().v1Plans).toEqual({ 'card-1': DRAFT, 'card-2': null })
  })

  test('gives the controls back after 15 seconds without an answer, says so and fetches the board past the queue', async () => {
    // Arrange
    vi.useFakeTimers()
    const { store, current } = renderPlans({ 'card-1': DRAFT })
    const { answer } = holdAnswer(approveV1Plan)
    act(() => {
      void current().handleV1PlanAction('card-1', { type: 'approve' })
    })

    // Act
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Assert
    expect(current().pendingV1PlanCardIds.size).toBe(0)
    expect(toast.warning).toHaveBeenCalledWith(
      'Could not confirm that the change was saved',
      expect.anything(),
    )
    expect(store.getState().boardSync).toMatchObject({
      isRefreshWanted: true,
      refreshBypassesActionQueue: true,
    })

    // A late answer is not shown: the fetch brings what is stored by then
    await act(async () => answer({ success: true, data: APPROVED }))
    expect(current().v1Plans['card-1']).toEqual(DRAFT)
  })

  test('a confirmation sends the plan it asked about, not one a fetch put on the card meanwhile', async () => {
    // Arrange: the owner was asked about the approved plan. While the
    // question was open, a fetch brought that plan with a step ticked
    const { current, applyFetch } = renderPlans({ 'card-1': APPROVED })
    applyFetch({ 'card-1': ONE_TICKED })
    vi.mocked(clearV1Plan).mockResolvedValue({
      success: false,
      error: 'The v1 plan has changed',
      errorCode: 'V1_PLAN_CHANGED',
    })

    // Act
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'clear' }, APPROVED),
    )

    // Assert
    expect(clearV1Plan).toHaveBeenCalledWith('card-1', APPROVED)
    expect(current().v1Plans['card-1']).toEqual(ONE_TICKED)
  })

  test('keeps the plan and gives the reason when the server refuses to save', async () => {
    // Arrange
    const { current } = renderPlans({ 'card-1': DRAFT })
    vi.mocked(approveV1Plan).mockResolvedValue({
      success: false,
      error: 'The v1 plan could not be saved. Try again.',
    })

    // Act
    await act(async () =>
      current().handleV1PlanAction('card-1', { type: 'approve' }),
    )

    // Assert
    expect(toast.error).toHaveBeenCalledWith('Failed to approve the v1 plan', {
      description: 'The v1 plan could not be saved. Try again.',
    })
    expect(current().v1Plans['card-1']).toEqual(DRAFT)
    expect(current().pendingV1PlanCardIds.size).toBe(0)
  })

  test('has the board fetched when the request broke off, because the change may be stored', async () => {
    // Arrange
    const { store, current } = renderPlans({ 'card-1': APPROVED })
    const { breakOff } = holdAnswer(clearV1Plan)
    act(() => {
      void current().handleV1PlanAction('card-1', { type: 'clear' })
    })

    // Act
    await act(async () => breakOff(new TypeError('fetch failed')))

    // Assert
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(toast.error).toHaveBeenCalledWith(
      'Failed to clear the v1 plan',
      expect.objectContaining({
        description: 'Reloading the board to show what was saved.',
      }),
    )
    expect(current().pendingV1PlanCardIds.size).toBe(0)
  })
})

/** What the owner typed in the dialog. */
const TYPED: V1PlanEdit = {
  definition: 'A user can share a board.',
  steps: ['docs/sharing.md exists'],
  proofUrl: null,
  state: 'draft',
}

/** That text as the server stores it. */
const WRITTEN: V1Plan = {
  definition: 'A user can share a board.',
  steps: [{ text: 'docs/sharing.md exists', done: false }],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

/**
 * The card of the plan and a control that was pressed in a dialog, on the
 * page, so a test can tell where the focus went.
 */
function putCardAndPressedControlOnThePage(): {
  card: HTMLElement
  pressedControl: HTMLButtonElement
} {
  const card = document.createElement('div')
  card.tabIndex = 0
  card.dataset['repoCardId'] = 'card-1'
  const pressedControl = document.createElement('button')
  document.body.append(card, pressedControl)
  pressedControl.focus()
  return { card, pressedControl }
}

describe('useV1PlanState, saving the v1 plan dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  test.each([
    { card: 'without a plan', plans: { 'card-1': null }, sentPlan: null },
    {
      card: 'with an approved plan',
      plans: { 'card-1': APPROVED },
      sentPlan: APPROVED,
    },
  ])(
    'sends the plan a card $card shows, shows what was stored and answers true',
    async ({ plans, sentPlan }) => {
      // Arrange
      const { current } = renderPlans(plans)
      vi.mocked(writeV1Plan).mockResolvedValue({
        success: true,
        data: WRITTEN,
      })

      // Act
      let outcome: V1PlanSaveOutcome | undefined
      await act(async () => {
        outcome = await current().saveV1PlanEdit('card-1', TYPED)
      })

      // Assert
      expect(outcome).toBe('stored')
      expect(writeV1Plan).toHaveBeenCalledWith('card-1', sentPlan, TYPED)
      expect(current().v1Plans['card-1']).toEqual(WRITTEN)
      expect(current().pendingV1PlanCardIds.size).toBe(0)
    },
  )

  test('answers "not stored" and gives the reason when the server refuses to save', async () => {
    // Arrange
    const { current } = renderPlans({ 'card-1': DRAFT })
    vi.mocked(writeV1Plan).mockResolvedValue({
      success: false,
      error: 'Too many project info requests. Please try again later.',
    })

    // Act
    let outcome: V1PlanSaveOutcome | undefined
    await act(async () => {
      outcome = await current().saveV1PlanEdit('card-1', TYPED)
    })

    // Assert
    expect(outcome).toBe('not stored')
    expect(toast.error).toHaveBeenCalledWith('Failed to save the v1 plan', {
      description: 'Too many project info requests. Please try again later.',
    })
    expect(current().v1Plans['card-1']).toEqual(DRAFT)
  })

  test('has the board fetched when the plan changed meanwhile, and leaves the focus in the dialog', async () => {
    // Arrange
    const { store, current } = renderPlans({ 'card-1': DRAFT })
    const { card, pressedControl } = putCardAndPressedControlOnThePage()
    vi.mocked(writeV1Plan).mockResolvedValue({
      success: false,
      error: 'The v1 plan has changed',
      errorCode: 'V1_PLAN_CHANGED',
    })

    // Act
    let outcome: V1PlanSaveOutcome | undefined
    await act(async () => {
      outcome = await current().saveV1PlanEdit('card-1', TYPED)
    })

    // Assert: the modal dialog is open, so the card behind it gets no focus
    expect(outcome).toBe('not stored')
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(toast.warning).toHaveBeenCalledWith('The v1 plan has changed', {
      description: 'Nothing was saved. The card loads the current plan.',
    })
    expect(document.activeElement).toBe(pressedControl)
    expect(document.activeElement).not.toBe(card)
  })

  test('answers "unconfirmed" after 15 seconds, without waiting for the answer and without a toast', async () => {
    // Arrange: the request never settles
    vi.useFakeTimers()
    const { current } = renderPlans({ 'card-1': DRAFT })
    holdAnswer(writeV1Plan)
    let outcome: V1PlanSaveOutcome | undefined
    act(() => {
      void current()
        .saveV1PlanEdit('card-1', TYPED)
        .then((answer) => {
          outcome = answer
        })
    })

    // Act
    await act(async () => vi.advanceTimersByTimeAsync(15_000))

    // Assert: the dialog is open and says so, a toast over it says it twice
    expect(outcome).toBe('unconfirmed')
    expect(current().pendingV1PlanCardIds.size).toBe(0)
    expect(toast.warning).not.toHaveBeenCalled()
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'A board save got no answer in time',
      { level: 'warning', tags: { action: 'v1Plan.write' } },
    )
  })

  test('answers "not stored" and has the board fetched when the request broke off', async () => {
    // Arrange
    const { store, current } = renderPlans({ 'card-1': DRAFT })
    vi.mocked(writeV1Plan).mockRejectedValue(new TypeError('fetch failed'))

    // Act
    let outcome: V1PlanSaveOutcome | undefined
    await act(async () => {
      outcome = await current().saveV1PlanEdit('card-1', TYPED)
    })

    // Assert
    expect(outcome).toBe('not stored')
    expect(store.getState().boardSync.isRefreshWanted).toBe(true)
    expect(toast.error).toHaveBeenCalledWith(
      'Failed to save the v1 plan',
      expect.objectContaining({
        description: 'Reloading the board to show what was saved.',
      }),
    )
  })

  test('sends no save for a card whose plan has a change on its way', async () => {
    // Arrange: Approve is on its way
    const { current } = renderPlans({ 'card-1': DRAFT })
    holdAnswer(approveV1Plan)
    act(() => {
      void current().handleV1PlanAction('card-1', { type: 'approve' })
    })

    // Act
    let outcome: V1PlanSaveOutcome | undefined
    await act(async () => {
      outcome = await current().saveV1PlanEdit('card-1', TYPED)
    })

    // Assert
    expect(outcome).toBe('not stored')
    expect(writeV1Plan).not.toHaveBeenCalled()
  })
})
