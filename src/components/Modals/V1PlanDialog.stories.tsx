/**
 * V1PlanDialog Component Stories
 *
 * The dialog the owner writes or edits a v1 plan in, in each of its modes.
 * What it does with the focus on a board is in `V1Block.stories.tsx`.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'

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
    onSave: fn(async () => true),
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

/** A draft: what is saved stays a draft. */
export const EditDraft: Story = {
  args: { plan: DRAFT },
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(dialog).toHaveAccessibleDescription(
      'The v1 plan of laststance/md2pdf-cli is saved as a draft. An agent works on it only after you approve it.',
    )
    await expect(screen.getByRole('textbox', { name: 'Step 2' })).toHaveValue(
      'pnpm test passes in CI',
    )
  },
}

/** An approved plan: a change takes the approval back. */
export const EditApproved: Story = {
  args: { plan: { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' } },
  play: async () => {
    await expect(
      await screen.findByRole('dialog', { name: 'Edit v1 Plan' }),
    ).toHaveAccessibleDescription(
      'The v1 plan of laststance/md2pdf-cli is approved. A change turns it back into a draft, and you approve it again.',
    )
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
