/**
 * Component Tests: the switch for a repository on several boards
 *
 * What a save does when it is refused or gets no answer is that of the other
 * switches, see PageSwitchList.test.tsx. Here is what this one adds.
 *
 * @see src/app/settings/SeveralBoardsSwitch.tsx
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import { SeveralBoardsSwitch } from '@/app/settings/SeveralBoardsSwitch'
import { setRepositoriesOnSeveralBoards } from '@/lib/actions/user-settings'

vi.mock('@/lib/actions/user-settings', () => ({
  setRepositoriesOnSeveralBoards: vi.fn(),
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn() } }))

beforeEach(() => {
  vi.clearAllMocks()
})

const theSwitch = (): HTMLElement =>
  screen.getByRole('switch', { name: 'Repositories on Several Boards' })

// Value: protects=a choice nobody could read is not overwritten by a press on what looks like "off"; fails_when=the switch can be pressed, or does not say why it cannot; why_new=this switch starts from a read that can fail; seam=none; no_claim=the report to Sentry
test('cannot be pressed when the setting could not be loaded, and says so', () => {
  render(<SeveralBoardsSwitch loaded={null} />)

  expect(theSwitch()).toBeDisabled()
  expect(theSwitch()).toHaveAccessibleDescription(
    'This setting could not be loaded. Reload the page.',
  )
})

// Value: protects=the switch shows the last press while saves are on their way, and what is stored after; fails_when=the answer to the first press puts the second one back; why_new=new control; seam=the action is a stand-in; no_claim=the order in which Next.js sends them
test('shows the last of two quick presses', async () => {
  // Arrange
  const answers: Array<() => void> = []
  vi.mocked(setRepositoriesOnSeveralBoards).mockImplementation(
    async (isAllowed) =>
      new Promise((resolve) => {
        answers.push(() =>
          resolve({ success: true, data: { isAllowed, at: 2 } }),
        )
      }),
  )
  render(<SeveralBoardsSwitch loaded={{ isAllowed: false, at: 1 }} />)

  // Act and assert
  await act(async () => fireEvent.click(theSwitch()))
  expect(theSwitch()).toBeChecked()
  await act(async () => fireEvent.click(theSwitch()))
  expect(theSwitch()).not.toBeChecked()
  await act(async () => answers[0]!())
  expect(theSwitch()).not.toBeChecked()
  await act(async () => answers[1]!())
  expect(theSwitch()).not.toBeChecked()
})

// Value: protects=what another browser chose last is shown when the page is sent again, also when this browser has saved the opposite before; fails_when=the switch keeps its own save, or an older page takes it back; why_new=review of #475: a boolean could not tell which of the two is newer; seam=the prop and the times stand in for the server; no_claim=when the page is sent again
test('shows the later of its own save and what the page was sent', async () => {
  // Arrange: off when the page was loaded, and turned on here
  vi.mocked(setRepositoriesOnSeveralBoards).mockResolvedValue({
    success: true,
    data: { isAllowed: true, at: 20 },
  })
  const { rerender } = render(
    <SeveralBoardsSwitch loaded={{ isAllowed: false, at: 10 }} />,
  )
  await act(async () => fireEvent.click(theSwitch()))
  expect(theSwitch()).toBeChecked()

  // Act and assert: a page from before the save changes nothing
  rerender(<SeveralBoardsSwitch loaded={{ isAllowed: false, at: 15 }} />)
  expect(theSwitch()).toBeChecked()

  // Act and assert: another browser turned it off since
  rerender(<SeveralBoardsSwitch loaded={{ isAllowed: false, at: 30 }} />)
  expect(theSwitch()).not.toBeChecked()
})
