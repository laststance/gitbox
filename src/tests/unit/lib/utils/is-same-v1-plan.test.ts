/**
 * Unit Tests: whether two v1 plans say the same
 *
 * A change that would store the plan as it is already is not written. A field
 * this comparison forgets would be dropped silently when it is the only one
 * that changed.
 */

import { describe, expect, test } from 'vitest'

import type { V1Plan } from '@/lib/models/domain'
import { isSameV1Plan } from '@/lib/utils/is-same-v1-plan'

const PLAN: V1Plan = {
  definition: 'A user can sign in.',
  steps: [
    { text: 'README.md exists', done: false },
    { text: 'pnpm test passes', done: false },
  ],
  proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

describe('isSameV1Plan', () => {
  test('a plan read twice is the same plan', () => {
    expect(isSameV1Plan(PLAN, structuredClone(PLAN))).toBe(true)
  })

  test('two repositories without a plan are the same', () => {
    expect(isSameV1Plan(null, null)).toBe(true)
  })

  test.each([
    { difference: 'the plan is gone', other: null },
    {
      difference: 'one letter of the definition',
      other: { ...PLAN, definition: 'A User can sign in.' },
    },
    {
      difference: 'the text of a step',
      other: {
        ...PLAN,
        steps: [
          { text: 'README.md exists', done: false },
          { text: 'pnpm build passes', done: false },
        ],
      },
    },
    {
      difference: 'a step that was ticked',
      other: {
        ...PLAN,
        steps: [
          { text: 'README.md exists', done: true },
          { text: 'pnpm test passes', done: false },
        ],
      },
    },
    {
      difference: 'the order of the steps',
      other: {
        ...PLAN,
        steps: [
          { text: 'pnpm test passes', done: false },
          { text: 'README.md exists', done: false },
        ],
      },
    },
    {
      difference: 'a step less',
      other: { ...PLAN, steps: [{ text: 'README.md exists', done: false }] },
    },
    {
      difference: 'a step more',
      other: {
        ...PLAN,
        steps: [...PLAN.steps, { text: 'CI is green', done: false }],
      },
    },
    { difference: 'the proof link', other: { ...PLAN, proofUrl: null } },
    {
      difference: 'the release link',
      other: {
        ...PLAN,
        releaseUrl: 'https://github.com/laststance/gitbox/releases/tag/1',
      },
    },
    {
      difference: 'the approval',
      other: { ...PLAN, approvedAt: '2026-12-26T09:00:00+00:00' },
    },
    {
      difference: 'the done date',
      other: { ...PLAN, doneAt: '2026-12-28T09:00:00+00:00' },
    },
  ])('tells two plans apart by $difference', ({ other }) => {
    expect(isSameV1Plan(PLAN, other)).toBe(false)
    expect(isSameV1Plan(other, PLAN)).toBe(false)
  })
})
