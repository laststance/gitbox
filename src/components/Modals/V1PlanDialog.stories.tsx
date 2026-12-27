/**
 * V1PlanDialog Component Stories
 *
 * The dialog the owner writes or edits a v1 plan in, in each of its modes and
 * states.
 * What it does with the focus on a board is in `V1Block.stories.tsx`.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'

import type { V1Plan } from '@/lib/models/domain'
import { toRepoCardId } from '@/lib/types/brands'

import { V1PlanDialog } from './V1PlanDialog'

const DRAFT: V1Plan = {
  definition: 'Turns one .md file into a PDF with one command.',
  steps: [
    { text: 'README.md has install and usage sections', done: false },
    { text: 'pnpm test passes in CI', done: false },
  ],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const meta = {
  title: 'Modals/V1PlanDialog',
  component: V1PlanDialog,
  args: {
    cardId: toRepoCardId('card-1'),
    repository: 'laststance/md2pdf-cli',
    isCardOnBoard: true,
    plan: null,
    isPending: false,
    onSave: fn(async () => 'stored' as const),
    onClose: fn(),
  },
  tags: ['autodocs'],
} satisfies Meta<typeof V1PlanDialog>

export default meta
type Story = StoryObj<typeof meta>

/** A repository without a plan. The definition has the focus. */
export const AddMode: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Add v1 Plan' })
    // It fades in
    await waitFor(async () => expect(dialog).toBeVisible())
    await expect(
      screen.getByRole('textbox', { name: 'v1 definition' }),
    ).toHaveFocus()
  },
}

/** A draft starts at Draft. */
export const EditDraft: Story = {
  args: { plan: DRAFT },
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(dialog).toHaveAccessibleDescription(
      'The v1 plan of laststance/md2pdf-cli. An agent works on it only while it is approved.',
    )
    await expect(screen.getByRole('textbox', { name: 'Step 2' })).toHaveValue(
      'pnpm test passes in CI',
    )
    await expect(screen.getByRole('radio', { name: 'Draft' })).toBeChecked()
  },
}

/** An approved plan starts at Approved, and Save approves its text again. */
export const EditApproved: Story = {
  args: { plan: { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' } },
  play: async () => {
    await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(screen.getByRole('radio', { name: 'Approved' })).toBeChecked()
    await waitFor(async () =>
      expect(
        screen.getByText(
          'Save approves the text above. An agent may work on its steps.',
        ),
      ).toBeVisible(),
    )
  },
}

/** A done plan can be read and edited: it starts at v1 done. */
export const EditDone: Story = {
  args: {
    plan: {
      ...DRAFT,
      steps: DRAFT.steps.map((step) => ({ ...step, done: true })),
      approvedAt: '2026-12-26T09:00:00+00:00',
      doneAt: '2026-12-28T09:00:00+00:00',
    },
  },
  play: async () => {
    await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(screen.getByRole('radio', { name: 'v1 done' })).toBeChecked()
    await expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue(
      'README.md has install and usage sections',
    )
    await waitFor(async () =>
      expect(screen.getByText('Every step counts as done.')).toBeVisible(),
    )
  },
}

/**
 * The hint follows the chosen state, the arrow keys move the choice, and Save
 * sends it.
 */
export const ChoosingAState: Story = {
  args: { plan: DRAFT },
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })

    // Act: a press on the label, then an arrow key held as a finger holds it
    await userEvent.click(screen.getByText('v1 done'))
    await expect(screen.getByRole('radio', { name: 'v1 done' })).toBeChecked()
    await userEvent.keyboard('{ArrowLeft>}')
    await waitFor(async () =>
      expect(screen.getByRole('radio', { name: 'Approved' })).toBeChecked(),
    )
    await userEvent.keyboard('{/ArrowLeft}')

    // Assert
    await expect(
      screen.getByRole('radiogroup', { name: 'State' }),
    ).toHaveAccessibleDescription(
      'Save approves the text above. An agent may work on its steps.',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await expect(args.onSave).toHaveBeenCalledWith({
      definition: 'Turns one .md file into a PDF with one command.',
      steps: [
        'README.md has install and usage sections',
        'pnpm test passes in CI',
      ],
      proofUrl: null,
      state: 'approved',
    })
  },
}

/** A save is on its way: nothing can be pressed, the dialog included. */
export const Saving: Story = {
  args: { plan: DRAFT, isPending: true },
  play: async () => {
    await expect(
      await screen.findByRole('button', { name: 'Saving…' }),
    ).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
  },
}

/** Each message stands under its input, and the first one has the focus. */
export const NothingTyped: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))

    // The dialog may still be fading in
    await waitFor(async () =>
      expect(screen.getByText('The v1 definition is empty')).toBeVisible(),
    )
    await expect(
      screen.getByText(
        'Without a step left, add the link to the CI run that shows it works',
      ),
    ).toBeVisible()
    await expect(
      screen.getByRole('textbox', { name: 'v1 definition' }),
    ).toHaveFocus()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
