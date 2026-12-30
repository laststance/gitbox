'use client'

import { createContext } from 'react'

interface OnboardingHostValue {
  /** Whether the button that plays it is shown. */
  isOffered: boolean
  /** Starts the onboarding of the page. */
  play: () => void
}

/**
 * What {@link OnboardingBeacon} asks. `null` where a page has no onboarding,
 * in the skeleton of a page and in the page with mock data.
 */
export const OnboardingHostContext = createContext<OnboardingHostValue | null>(
  null,
)
