/**
 * Onboarding Stories
 *
 * The onboarding of each page from its first step to its last, as a press on
 * the beacon starts it. A story runs without a server, as the onboarding does.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import type { OnboardingPageId } from '@/lib/page-switches/model'
import { store } from '@/lib/redux/store'

import { OnboardingRun } from './OnboardingRun'

const meta = {
  title: 'Onboarding/OnboardingRun',
  component: OnboardingRun,
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/inbox' } },
  },
  args: {
    pageId: 'inbox',
    settings: store.getState().settings,
    onLastStepShown: fn(),
    onEnd: fn(),
  },
  tags: ['autodocs'],
} satisfies Meta<typeof OnboardingRun>

export default meta
type Story = StoryObj<typeof meta>

/** The popover stands beside the page, at the end of the document. */
const popover = () => within(document.querySelector('.driver-popover')!)

/** Waits until a step is on the screen and has the focus. */
async function expectStep(title: string, progress: string): Promise<void> {
  await waitFor(
    async () => {
      await expect(popover().getByText(title)).toBeVisible()
      await expect(popover().getByText(progress)).toBeVisible()
      await expect(
        document
          .querySelector('.driver-popover')
          ?.contains(document.activeElement),
      ).toBe(true)
    },
    { timeout: 5000 },
  )
}

const press = async (name: string): Promise<void> =>
  userEvent.click(popover().getByRole('button', { name }))

/** Goes through all steps with `Next`, and ends with `Done`. */
function playWithNext(
  pageId: OnboardingPageId,
  titles: readonly string[],
): Story {
  return {
    args: { pageId },
    play: async ({ args }): Promise<void> => {
      for (const [index, title] of titles.entries()) {
        await expectStep(title, `${index + 1} of ${titles.length}`)
        const isLast = index === titles.length - 1
        await expect(args.onLastStepShown).toHaveBeenCalledTimes(isLast ? 1 : 0)
        await press(isLast ? 'Done' : 'Next')
      }
      await expect(args.onEnd).toHaveBeenCalledOnce()
      await expect(document.querySelector('.driver-popover')).toBeNull()
    },
  }
}

// Value: protects=each onboarding leads from its first step to its last with `Next` alone, and every step finds what it points at; fails_when=a part of a page loses the mark a step looks for, or a panel does not open or close with the steps; why_new=new; seam=the mock data; no_claim=the hands-on steps, see onboarding.spec.ts
/** Five steps over a list, a stage, a number, the views and the bar. */
export const RepositoryInbox: Story = playWithNext('inbox', [
  'Every repository in one list',
  'Give one a stage',
  'See how much is left',
  'Look at a part of them',
  'Move many at once',
])

/** Four columns, and three buttons of the cards in them. */
export const FocusBoard: Story = playWithNext('focus', [
  'What to work on now',
  'Keep Now short',
  'Start one',
  'Or move it yourself',
  'Finish it',
])

/** The last step stands in the details panel, which `Next` opens. */
export const ProjectCockpit: Story = playWithNext('cockpit', [
  'What a repository needs',
  'Open what is behind it',
  'Open the details',
  'Its services in groups',
])

/** The panel opens for the fourth step, and closes for the fifth. */
export const Vigil: Story = playWithNext('vigil', [
  'What needs you',
  'The last 13 weeks',
  'See every reason',
  'More than one reason',
  'What you can leave',
])

/** Three boards that do not exist. */
export const Boards: Story = playWithNext('boards', [
  'A board holds repositories',
  'Keep it at hand',
  'Put them in order',
  'Make another one',
  'Work on it',
])

// Value: protects=`Again` starts with the mock data as it was at first, and `Previous` goes back; fails_when=the repository that was given a stage is still gone; why_new=new; seam=as above; no_claim=none beyond protects
/** A stage is chosen, and `Again` brings the repository back. */
export const AgainAfterAStage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expectStep('Every repository in one list', '1 of 5')
    await press('Next')
    await expectStep('Give one a stage', '2 of 5')
    await userEvent.click(
      canvas.getByRole('combobox', {
        name: 'Stage of your-name/weather-widget',
      }),
    )
    await userEvent.click(
      await within(document.body).findByRole('option', { name: 'Active' }),
    )
    await expectStep('See how much is left', '3 of 5')
    await expect(canvas.getByText('4 of 8 out of Inbox')).toBeVisible()
    await press('Next')
    await expectStep('Look at a part of them', '4 of 5')
    await press('Previous')
    await expectStep('See how much is left', '3 of 5')
    await press('Next')
    await expectStep('Look at a part of them', '4 of 5')
    await press('Next')
    await expectStep('Move many at once', '5 of 5')
    await press('Again')
    await expectStep('Every repository in one list', '1 of 5')
    await expect(canvas.getByText('3 of 8 out of Inbox')).toBeVisible()
  },
}
