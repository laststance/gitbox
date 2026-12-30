/**
 * Component Tests: the beacon, and what the end of an onboarding saves
 *
 * The steps themselves run in a browser (e2e/logged-in/onboarding.spec.ts).
 * Here a stand-in for them ends the onboarding as the test says.
 *
 * @see src/components/Onboarding/OnboardingHost.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { OnboardingBeacon, OnboardingHost } from '@/components/Onboarding'
import type { OnboardingRunProps } from '@/components/Onboarding/OnboardingRun'
import { PageSwitchesProvider } from '@/components/PageSwitches'
import { setOnboardingSwitch } from '@/lib/actions/user-settings'
import type { OnboardingPageId } from '@/lib/page-switches/model'
import pageSwitchesReducer from '@/lib/redux/slices/pageSwitchesSlice'
import settingsReducer from '@/lib/redux/slices/settingsSlice'

const loadRun = vi.hoisted(() => vi.fn<() => void>())
vi.mock('@/components/Onboarding/OnboardingRun', () => ({
  get OnboardingRun() {
    loadRun()
    return ({ onLastStepShown, onEnd }: OnboardingRunProps) => (
      <>
        <p>Mock page</p>
        <button onClick={onLastStepShown}>Show the last step</button>
        <button onClick={onEnd}>End</button>
      </>
    )
  },
}))
vi.mock('@/lib/actions/user-settings', () => ({
  setOnboardingSwitch: vi.fn(),
}))
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn() } }))

beforeEach(() => {
  vi.clearAllMocks()
  loadRun.mockReset()
  vi.useFakeTimers()
  return (): void => {
    vi.useRealTimers()
  }
})

/** Repository Inbox of a user whose pages offer the onboardings named. */
function renderInbox(...onboardingPageIds: OnboardingPageId[]): void {
  const store = configureStore({
    reducer: { pageSwitches: pageSwitchesReducer, settings: settingsReducer },
  })
  const switches = { offPageIds: [], onboardingPageIds, at: 1_000 }
  render(
    <Provider store={store}>
      <PageSwitchesProvider switches={switches}>
        <OnboardingHost pageId="inbox">
          <h1>Repository Inbox</h1>
          <OnboardingBeacon />
          <label>
            Search <input />
          </label>
        </OnboardingHost>
      </PageSwitchesProvider>
    </Provider>,
  )
}

const findBeacon = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Play onboarding' })
const click = async (name: string): Promise<void> =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await vi.advanceTimersByTimeAsync(0)
  })

// Value: protects=the beacon is where the user has not finished the onboarding, and only there; fails_when=another page's switch is read, or it is shown without one; why_new=new control; seam=none; no_claim=the headers it stands in, see onboarding.spec.ts
test('offers the onboarding of the page that is on, and none when it is off', () => {
  renderInbox('inbox', 'vigil')
  expect(findBeacon()).toBeVisible()
})
test('offers nothing when the onboarding of this page is off', () => {
  renderInbox('focus', 'vigil')
  expect(findBeacon()).not.toBeInTheDocument()
})

// Value: protects=who closes early can play it later, and finds the page and what they typed as they left it; fails_when=the end is saved as finished, the page is built anew, or the focus is lost; why_new=new control; seam=the steps are a stand-in; no_claim=scrolling, which happy-dom does not do
test('brings the page back as it was after an early end, and saves nothing', async () => {
  // Arrange
  renderInbox('inbox')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'gitbox' } })

  // Act and assert: the page of the user makes way
  await click('Play onboarding')
  expect(screen.getByText('Mock page')).toBeVisible()
  expect(screen.getByText('Repository Inbox')).not.toBeVisible()
  expect(findBeacon()).not.toBeInTheDocument()

  // Act and assert
  await click('End')
  expect(screen.queryByText('Mock page')).not.toBeInTheDocument()
  expect(screen.getByRole('textbox')).toHaveValue('gitbox')
  expect(findBeacon()).toHaveFocus()
  expect(setOnboardingSwitch).not.toHaveBeenCalled()
})

// Value: protects=after the last step the beacon goes at once and the account has it, and a refused save brings it back with the reason; fails_when=the beacon waits for the server, stays gone after a refusal, or nobody is told; why_new=new control; seam=as above, and the action; no_claim=that another browser sees it
test('saves that the onboarding is finished, and takes it back when the save is refused', async () => {
  // Arrange
  let refuse = (): void => {}
  vi.mocked(setOnboardingSwitch).mockReturnValue(
    new Promise((resolve) => {
      refuse = (): void =>
        resolve({ success: false, error: 'Too many requests. Wait a moment.' })
    }),
  )
  renderInbox('inbox')

  // Act: `Again` leads to the last step a second time
  await click('Play onboarding')
  await click('Show the last step')
  await click('Show the last step')

  // Assert: saved there, because Back leaves without an end
  expect(setOnboardingSwitch).toHaveBeenCalledExactlyOnceWith('inbox', false)

  // Act and assert: gone before the answer, and the title has the focus
  await click('End')
  expect(findBeacon()).not.toBeInTheDocument()
  expect(screen.getByRole('heading')).toHaveFocus()

  // Act and assert: refused
  await act(async () => refuse())
  expect(findBeacon()).toBeVisible()
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'Could not save that you finished the onboarding',
    { description: 'Too many requests. Wait a moment.' },
  )
})

// Value: protects=a press never ends in nothing: when the code of the onboarding cannot be loaded, the user hears it and can reload; fails_when=the failure is lost, or the beacon is dead after it; why_new=the code is loaded with the press; seam=the load is made to fail; no_claim=why it failed
test('says so when the onboarding cannot be loaded', async () => {
  // Arrange
  loadRun.mockImplementation(() => {
    throw new Error('Loading chunk 42 failed')
  })
  renderInbox('inbox')

  // Act
  await click('Play onboarding')

  // Assert
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'The onboarding could not be loaded',
    expect.objectContaining({
      action: { label: 'Reload page', onClick: expect.any(Function) },
    }),
  )
  expect(screen.getByText('Repository Inbox')).toBeVisible()
  expect(findBeacon()).toBeVisible()
})
