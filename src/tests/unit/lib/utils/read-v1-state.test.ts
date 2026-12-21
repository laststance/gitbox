/**
 * Unit Tests: how far a repository is on the way to v1
 *
 * The card, the rules of a change and the MCP queue all ask readV1State. A
 * rule that shifts here moves what agents may write: a draft read as approved
 * would let one start work the owner never agreed to.
 */

import { describe, expect, test } from 'vitest'

import type { V1Plan } from '@/lib/models/domain'
import { readV1State } from '@/lib/utils/read-v1-state'

const OPEN_STEP = { text: 'README.md exists', done: false }
const DONE_STEP = { text: 'pnpm test passes', done: true }

/** A plan with one step left that nobody approved. */
const DRAFT: V1Plan = {
  definition: 'A user can sign in.',
  steps: [OPEN_STEP, DONE_STEP],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

describe('readV1State', () => {
  test.each([
    { repository: 'without a plan', plan: null, state: 'none' },
    { repository: 'whose plan nobody approved', plan: DRAFT, state: 'draft' },
    {
      repository: 'whose unapproved plan has nothing left',
      plan: { ...DRAFT, steps: [] },
      state: 'draft',
    },
    {
      repository: 'with an approved plan and a step left',
      plan: { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' },
      state: 'approved',
    },
    {
      repository: 'with every step of an approved plan done',
      plan: {
        ...DRAFT,
        steps: [DONE_STEP],
        approvedAt: '2026-12-26T09:00:00+00:00',
      },
      state: 'ready',
    },
    {
      repository: 'whose approved plan never had a step',
      plan: {
        ...DRAFT,
        steps: [],
        approvedAt: '2026-12-26T09:00:00+00:00',
      },
      state: 'ready',
    },
    {
      repository: 'marked v1 done',
      plan: {
        ...DRAFT,
        steps: [DONE_STEP],
        approvedAt: '2026-12-26T09:00:00+00:00',
        doneAt: '2026-12-28T09:00:00+00:00',
      },
      state: 'done',
    },
  ])('a repository $repository is "$state"', ({ plan, state }) => {
    expect(readV1State(plan)).toBe(state)
  })
})
