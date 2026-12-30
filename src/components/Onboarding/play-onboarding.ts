import { driver, type DriveStep, type PopoverDOM } from 'driver.js'

import type { OnboardingStep } from './onboarding-steps'

import 'driver.js/dist/driver.css'
import './onboarding.css'

/** The details panel of the mock page. No other dialog can be open. */
const PANEL_SELECTOR = '[role="dialog"]:not(.driver-popover)'
/** The same while it does not slide out. */
const OPEN_PANEL_SELECTOR = `${PANEL_SELECTOR}[data-state="open"]`
/** An open list of options: Radix draws it at the end of the document. */
const OPTIONS_SELECTOR =
  '[data-radix-popper-content-wrapper]:has([role="listbox"])'
/** How long a step waits for what it points at. */
const TARGET_TIME_LIMIT_MS = 3000

/** Keys that work on the buttons of the popover and on what a step points at. */
const PRESS_KEYS = [
  'Enter',
  ' ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]

interface PlayOnboardingParams {
  /** The mock page. The page of the user is still in the document, hidden. */
  page: HTMLElement
  steps: readonly OnboardingStep[]
  /** Another popover is on the screen, and gets the focus. */
  onPopoverChange: (popover: HTMLElement) => void
  /** The last step is on the screen. */
  onLastStepShown: () => void
  /** `Again` was pressed. */
  onAgain: () => void
  /** `Done`, the close button or Escape. */
  onEnd: () => void
}

/** The onboarding that is on the screen. */
export interface PlayedOnboarding {
  /** A stage was saved: the step that waits for one is done. */
  tellStageSaved: () => void
  /** Takes everything off the screen, without a word to the caller. */
  stop: () => void
}

/**
 * Leads through the steps of an onboarding, on the mock page.
 *
 * driver.js draws the popover and dims the rest. What it does not do is here:
 *
 * - **The details panel** opens and closes with the steps that stand in it,
 *   whichever way the user goes.
 * - **Escape** ends the onboarding from everywhere. Inside the panel it would
 *   close the panel and leave the step with nothing to point at. An open list
 *   of options takes it first.
 * - **Keys** reach the popover and what a step lets the user try, and nothing
 *   else: neither the shortcuts of the page nor a control that is only shown.
 *
 * Called by {@link OnboardingRun} once the mock page is on the screen.
 *
 * @param params - See {@link PlayOnboardingParams}.
 * @returns What the mock page tells it, and the way to stop it.
 * @example
 * const played = playOnboarding({ page, steps, onLastStepShown, onAgain, onEnd })
 * played.stop()
 */
export function playOnboarding({
  page,
  steps,
  onPopoverChange,
  onLastStepShown,
  onAgain,
  onEnd,
}: PlayOnboardingParams): PlayedOnboarding {
  const controller = new AbortController()
  const { signal } = controller
  const findPanel = (): Element | null =>
    document.querySelector(OPEN_PANEL_SELECTOR)
  const findTarget = ({ target, isInPanel }: OnboardingStep): Element | null =>
    (isInPanel ? findPanel() : page)?.querySelector(target) ?? null

  /** The step the user is on or on the way to: a second press starts nothing. */
  let shownIndex = 0
  /** One move after another: a panel that opens is there to be closed again. */
  let lastMove: Promise<void> = Promise.resolve()

  const goTo = (index: number): void => {
    if (!steps[index] || index === shownIndex) return
    shownIndex = index
    lastMove = lastMove.then(async () => moveTo(index))
  }

  const moveTo = async (index: number): Promise<void> => {
    // Another press may have come meanwhile. Its move follows this one
    const isOutdated = (): boolean => signal.aborted || index !== shownIndex
    const step = steps[index]
    if (!step || isOutdated()) return
    if (step.isInPanel && !findPanel()) {
      const opener = steps[index - 1]
      if (opener) press(findTarget(opener))
    }
    // Both move the focus on their own, and the popover has to have it last
    if (step.isInPanel) await waitForPanelFocus(signal)
    else await closePanel(signal)
    if (!isOutdated()) tour.moveTo(index)
  }

  const end = (): void => {
    controller.abort()
    tour.destroy()
    onEnd()
  }

  const toDriveStep = (step: OnboardingStep, index: number): DriveStep => ({
    // The hidden page has the same parts: the document is not asked
    element: () => findTarget(step) as Element,
    waitForElement: TARGET_TIME_LIMIT_MS,
    disableActiveInteraction: step.handsOn === undefined,
    ...(step.handsOn === 'choose-stage' && {
      allowedElements: OPTIONS_SELECTOR,
    }),
    popover: {
      title: toHtml(step.title),
      description: toHtml(step.text),
      ...(step.handsOn === 'choose-stage' && { side: 'top' as const }),
      showButtons:
        index === 0 ? ['next', 'close'] : ['previous', 'next', 'close'],
      onNextClick: (): void => (steps[index + 1] ? goTo(index + 1) : end()),
      onPrevClick: (): void => goTo(index - 1),
      onCloseClick: end,
    },
    onHighlightStarted: (element): void => {
      if (index === steps.length - 1) onLastStepShown()
      if (step.handsOn !== 'press' || !element) return
      element.addEventListener(
        'click',
        // Once the page has handled it: the panel it opens is there then. Not
        // when Next pressed it, or Previous came meanwhile
        () =>
          setTimeout(() => {
            if (shownIndex === index) goTo(index + 1)
          }),
        { once: true, signal },
      )
    },
  })

  const tour = driver({
    steps: steps.map(toDriveStep),
    animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    duration: 250,
    overlayClickBehavior: 'none',
    popoverClass: 'onboarding-popover',
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    onHighlighted: (_element, _step, { state }) => {
      if (state.popover) void focusPopover(state.popover, signal)
    },
    closeBtnLabel: 'Close onboarding',
    // Whatever driver.js would end it for, the page of the user comes back
    onDestroyStarted: () => end(),
    onPopoverRender: ({ wrapper, footerButtons, nextButton }) => {
      // The shortcuts of the page ask for it (isOverlayOpen)
      wrapper.dataset.overlay = ''
      onPopoverChange(wrapper)
      if (shownIndex !== steps.length - 1) return
      const againButton = document.createElement('button')
      againButton.type = 'button'
      againButton.className = 'driver-popover-footer-btn'
      againButton.textContent = 'Again'
      againButton.addEventListener('click', onAgain, { signal })
      footerButtons.insertBefore(againButton, nextButton)
    },
  })

  const guardKey = (event: KeyboardEvent): void => {
    const { key, target } = event
    const isInOptions = isWithin(target, OPTIONS_SELECTOR)
    if (key === 'Escape') {
      // Radix closes the list
      if (document.querySelector(OPTIONS_SELECTOR)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      end()
      return
    }
    // driver.js leads it round the popover and what the step points at
    if (key === 'Tab') return
    // The browser still gets its own: ⌘R, ⌘C
    if (event.metaKey || event.ctrlKey || event.altKey) {
      event.stopImmediatePropagation()
      return
    }
    if (isInOptions) return

    const step = steps[shownIndex]
    const isUsable =
      isWithin(target, '.driver-popover') ||
      (step?.handsOn !== undefined &&
        isWithin(target, '.driver-active-element'))
    if (isUsable && PRESS_KEYS.includes(key)) return
    event.stopImmediatePropagation()
    // A menu opens and a drag begins with the key, before any click
    if (PRESS_KEYS.includes(key)) event.preventDefault()
  }
  // Before driver.js listens, and before the page does
  window.addEventListener('keydown', guardKey, { capture: true, signal })
  tour.drive()

  return {
    tellStageSaved: (): void => {
      if (steps[shownIndex]?.handsOn === 'choose-stage') {
        goTo(shownIndex + 1)
      }
    },
    stop: (): void => {
      controller.abort()
      tour.destroy()
    },
  }
}

const isWithin = (target: EventTarget | null, selector: string): boolean =>
  target instanceof Element && target.closest(selector) !== null

/** Presses for the user what a step points at, or the first button in it. */
function press(target: Element | null): void {
  const button = target?.matches('button')
    ? target
    : target?.querySelector('[data-row-control="details"]')
  if (button instanceof HTMLElement) button.click()
}

/** Frames the page may take to let the popover have the focus. */
const POPOVER_FOCUS_FRAMES = 10

/**
 * Puts the focus on the popover, and tries again until it is there. The page
 * gives it to a control of its own after a change, and an open panel lets it go
 * only once it knows the popover ({@link OnboardingFocusBranch}).
 */
async function focusPopover(
  { wrapper, nextButton }: PopoverDOM,
  signal: AbortSignal,
): Promise<void> {
  for (let frame = 0; frame < POPOVER_FOCUS_FRAMES; frame += 1) {
    if (wrapper.contains(document.activeElement) || signal.aborted) return
    nextButton.focus()
    await waitForFrame()
  }
}

const waitForFrame = async (): Promise<unknown> =>
  new Promise((resolve) => requestAnimationFrame(resolve))

/** Frames the panel may take to open and to put the focus where it wants it. */
const PANEL_FOCUS_FRAMES = 30

/** Waits until the details panel has taken the focus, as Radix has it do. */
async function waitForPanelFocus(signal: AbortSignal): Promise<void> {
  for (let frame = 0; frame < PANEL_FOCUS_FRAMES; frame += 1) {
    const panel = document.querySelector(OPEN_PANEL_SELECTOR)
    if (panel?.contains(document.activeElement) || signal.aborted) return
    await waitForFrame()
  }
}

/**
 * Closes the details panel when it is open, and waits until it has slid out and
 * has given the focus back to the page.
 */
async function closePanel(signal: AbortSignal): Promise<void> {
  if (!document.querySelector(PANEL_SELECTOR)) return
  press(document.querySelector(`${OPEN_PANEL_SELECTOR} > [data-dialog-close]`))
  while (document.querySelector(PANEL_SELECTOR) && !signal.aborted) {
    await waitForFrame()
  }
  // Radix gives it back in a timeout of its own, which was set before this one
  await new Promise((resolve) => setTimeout(resolve))
}

/** driver.js writes a text into the page as HTML. */
const toHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
