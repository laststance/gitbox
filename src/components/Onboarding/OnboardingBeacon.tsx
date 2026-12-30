'use client'

import { memo, useContext } from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

import { OnboardingHostContext } from './onboarding-host-context'

/** Marks the beacon for {@link OnboardingHost}, which gives it the focus. */
export const BEACON_SELECTOR = '[data-onboarding="beacon"]'

/**
 * The beacon: a blue dot beside the title of a page that plays its onboarding.
 *
 * It asks {@link OnboardingHost} by context and renders nothing without one, so
 * a header can be drawn by the skeleton and by a page without an onboarding
 * too. Rendered by {@link PageHeader} and {@link BoardsPageHeader}. As high as a
 * line of the title, so nothing below moves when it goes.
 *
 * @example
 * <h1>Vigil</h1>
 * <OnboardingBeacon />
 */
export const OnboardingBeacon = memo(function OnboardingBeacon() {
  const host = useContext(OnboardingHostContext)
  if (!host?.isOffered) return null

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-onboarding="beacon"
            aria-label="Play onboarding"
            // after: a finger needs 44px, the line of the title has 28
            className="focus-visible:ring-ring relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:outline-none sm:h-8"
            onClick={host.play}
          >
            <span aria-hidden className="relative flex size-3">
              <span className="bg-beacon absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
              <span className="bg-beacon relative inline-flex size-3 rounded-full" />
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent>Play onboarding</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}, areServerRenderedPropsEqual)
