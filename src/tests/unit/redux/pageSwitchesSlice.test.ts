/**
 * Unit Tests: which answer about the switches of the pages counts
 *
 * @see src/lib/redux/slices/pageSwitchesSlice.ts
 */

import { expect, test } from 'vitest'

import reducer, {
  pageSwitchesReceived,
} from '@/lib/redux/slices/pageSwitchesSlice'

// Value: protects=a page the router kept from before a save does not bring the links back; fails_when=the last answer to arrive wins, whatever its time; why_new=new state; seam=none; no_claim=who sends them
test('an older answer does not take the place of a later one', () => {
  const afterSave = reducer(
    undefined,
    pageSwitchesReceived({
      offPageIds: ['focus'],
      onboardingPageIds: [],
      at: 200,
    }),
  )

  expect(
    reducer(
      afterSave,
      pageSwitchesReceived({ offPageIds: [], onboardingPageIds: [], at: 100 }),
    ),
  ).toEqual({
    latest: { offPageIds: ['focus'], onboardingPageIds: [], at: 200 },
  })
  // Of the same time the one that comes now is the last save of this tab
  expect(
    reducer(
      afterSave,
      pageSwitchesReceived({
        offPageIds: ['vigil'],
        onboardingPageIds: [],
        at: 200,
      }),
    ),
  ).toEqual({
    latest: { offPageIds: ['vigil'], onboardingPageIds: [], at: 200 },
  })
})
