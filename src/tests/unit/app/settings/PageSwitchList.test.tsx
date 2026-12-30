/**
 * Component Tests: the switches of the pages in the settings
 *
 * What a save does when it does not simply work. That a page then has no link
 * is checked in a browser (e2e/logged-in/page-switches.spec.ts).
 *
 * @see src/app/settings/PageSwitchList.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'

import { PageSwitchList } from '@/app/settings/PageSwitchList'
import { PageSwitchesProvider } from '@/components/PageSwitches'
import { setPageSwitch } from '@/lib/actions/user-settings'
import pageSwitchesReducer from '@/lib/redux/slices/pageSwitchesSlice'

vi.mock('@/lib/actions/user-settings', () => ({ setPageSwitch: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), warning: vi.fn() },
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  return (): void => {
    vi.useRealTimers()
  }
})

const switchOf = (name: string): HTMLElement =>
  screen.getByRole('switch', { name })

/** The switches of a user with every page on. */
function renderSwitches(): void {
  const store = configureStore({
    reducer: { pageSwitches: pageSwitchesReducer },
  })
  render(
    <Provider store={store}>
      <PageSwitchesProvider switches={EVERY_PAGE_ON}>
        <PageSwitchList />
      </PageSwitchesProvider>
    </Provider>,
  )
}
const EVERY_PAGE_ON = { offPageIds: [], onboardingPageIds: [], at: 1_000 }

// Value: protects=the switch shows what is saved: it moves at once, goes back when the save is refused, and the reason is given; fails_when=it stays off after a refusal, or nobody is told; why_new=new control; seam=the action is a stand-in; no_claim=the links
test('a refused save puts the switch back and says why', async () => {
  // Arrange
  let refuse = (): void => {}
  vi.mocked(setPageSwitch).mockReturnValue(
    new Promise((resolve) => {
      refuse = (): void =>
        resolve({ success: false, error: 'Too many requests. Wait a moment.' })
    }),
  )
  renderSwitches()

  // Act and assert: at once, and not locked
  await act(async () => fireEvent.click(switchOf('Focus Board')))
  expect(setPageSwitch).toHaveBeenCalledExactlyOnceWith('focus', false)
  expect(switchOf('Focus Board')).not.toBeChecked()
  expect(switchOf('Focus Board')).toBeEnabled()

  // Act and assert: refused
  await act(async () => refuse())
  expect(switchOf('Focus Board')).toBeChecked()
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    'The switch was not saved',
    { description: 'Too many requests. Wait a moment.' },
  )
})

// Value: protects=a save nobody answers is told after 15 seconds with a way to find out, and its late answer still counts; fails_when=the switch stays as it was pressed for ever, the notice is missing, or the late answer is dropped; why_new=new control; seam=as above, with a clock that is moved by hand; no_claim=what the server made of it
test('a save without an answer is told after 15 seconds, and a late answer counts', async () => {
  // Arrange
  let answerLate = (): void => {}
  vi.mocked(setPageSwitch).mockReturnValue(
    new Promise((resolve) => {
      answerLate = (): void =>
        resolve({
          success: true,
          data: { offPageIds: ['focus'], onboardingPageIds: [], at: 2_000 },
        })
    }),
  )
  renderSwitches()
  await act(async () => fireEvent.click(switchOf('Focus Board')))

  // Act and assert: no answer
  await act(async () => vi.advanceTimersByTimeAsync(14_999))
  expect(toast.warning).not.toHaveBeenCalled()
  await act(async () => vi.advanceTimersByTimeAsync(1))
  expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
    'Could not confirm that the change was saved',
    expect.objectContaining({
      action: { label: 'Reload page', onClick: expect.any(Function) },
    }),
  )
  expect(switchOf('Focus Board')).toBeChecked()

  // Act and assert: it comes after all
  await act(async () => answerLate())
  expect(switchOf('Focus Board')).not.toBeChecked()
})

// Value: protects=two pages can be turned off one right after the other: no press is lost while the first save is on its way; fails_when=the answer to the first one puts the second switch back; why_new=new control; seam=as above; no_claim=the order in which Next.js sends them
test('a second press holds while the first save is answered', async () => {
  // Arrange
  const answers: Array<() => void> = []
  vi.mocked(setPageSwitch).mockImplementation(
    async (pageId) =>
      new Promise((resolve) => {
        const at = 2_000 + answers.length
        const offPageIds =
          pageId === 'focus'
            ? (['focus'] as const)
            : (['focus', 'vigil'] as const)
        answers.push(() =>
          resolve({
            success: true,
            data: { offPageIds: [...offPageIds], onboardingPageIds: [], at },
          }),
        )
      }),
  )
  renderSwitches()

  // Act
  await act(async () => fireEvent.click(switchOf('Focus Board')))
  await act(async () => fireEvent.click(switchOf('Vigil')))
  await act(async () => answers[0]!())

  // Assert
  expect(switchOf('Focus Board')).not.toBeChecked()
  expect(switchOf('Vigil')).not.toBeChecked()

  // Act and assert
  await act(async () => answers[1]!())
  expect(switchOf('Focus Board')).not.toBeChecked()
  expect(switchOf('Vigil')).not.toBeChecked()
  expect(switchOf('Boards')).toBeChecked()
})
