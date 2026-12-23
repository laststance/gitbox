/**
 * Unit Tests: the state the v1 plan dialog starts at
 *
 * A save that keeps the state changes no date. A plan read as another state
 * than it is in would be approved, reopened or closed by a save that only
 * corrected a typo.
 */

import { describe, expect, test } from 'vitest'

import type { V1Plan } from '@/lib/models/domain'
import { toV1StateChoice } from '@/lib/utils/to-v1-state-choice'

/** A plan with one step left that nobody approved. */
const DRAFT: V1Plan = {
  definition: 'A user can sign in.',
  steps: [{ text: 'README.md exists', done: false }],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const APPROVED: V1Plan = { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' }

/** Approved, with its only step done. */
const READY: V1Plan = {
  ...APPROVED,
  steps: [{ text: 'README.md exists', done: true }],
}

describe('toV1StateChoice', () => {
  test.each([
    { repository: 'without a plan', plan: null, choice: 'draft' },
    { repository: 'with a draft', plan: DRAFT, choice: 'draft' },
    { repository: 'with an approved plan', plan: APPROVED, choice: 'approved' },
    { repository: 'that is ready to release', plan: READY, choice: 'approved' },
    {
      repository: 'marked v1 done',
      plan: { ...READY, doneAt: '2026-12-28T09:00:00+00:00' },
      choice: 'done',
    },
  ])(
    'the dialog of a repository $repository starts at "$choice"',
    ({ plan, choice }) => {
      expect(toV1StateChoice(plan)).toBe(choice)
    },
  )
})
