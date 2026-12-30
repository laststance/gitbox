'use client'

import { useFocusScopeBranch } from '@radix-ui/react-focus-scope'
import { createContext, memo, useContext } from 'react'

/** The popover of the step on the screen. `null` where no onboarding plays. */
export const OnboardingPopoverContext = createContext<HTMLElement | null>(null)

/**
 * Lets the keyboard focus go from a dialog to the popover of an onboarding, as
 * {@link ToastFocusBranch} does for a toast. The popover stands beside the
 * dialog, and the focus trap of the dialog would take the focus back.
 *
 * Draws nothing. Rendered inside {@link RepositoryDetailsPanel}, the one dialog
 * an onboarding opens.
 *
 * @example
 * <DialogContent>
 *   <OnboardingFocusBranch />
 * </DialogContent>
 */
export const OnboardingFocusBranch = memo(
  function OnboardingFocusBranch(): null {
    useFocusScopeBranch(useContext(OnboardingPopoverContext))
    return null
  },
)
