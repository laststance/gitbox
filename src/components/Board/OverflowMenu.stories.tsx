/**
 * OverflowMenu Component Stories
 *
 * A dropdown menu component for the actions of a repository card on a board.
 * Includes actions like opening GitHub, production URLs, tracking dashboards,
 * Supabase dashboards, moving the card to another board and removing it.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'

import type { V1Plan } from '@/lib/models/domain'
import { toRepoCardId } from '@/lib/types/brands'

import { OverflowMenu } from './OverflowMenu'

const meta = {
  title: 'Board/OverflowMenu',
  component: OverflowMenu,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof OverflowMenu>

export default meta
type Story = StoryObj<typeof meta>

/** The menu as a card on a board shows it: the GitHub link and the two board actions. */
export const WithBoardActions: Story = {
  args: {
    cardId: toRepoCardId('card-1'),
    repoOwner: 'octocat',
    repoName: 'example-repo',
    onMoveToAnotherBoard: (id) => console.log('Move to another board:', id),
    onRemove: (id) => console.log('Remove from board:', id),
  },
}

export const Minimal: Story = {
  args: {
    cardId: toRepoCardId('card-3'),
    repoOwner: 'octocat',
    repoName: 'example-repo',
  },
}

export const WithAllUrls: Story = {
  args: {
    cardId: toRepoCardId('card-4'),
    repoOwner: 'octocat',
    repoName: 'example-repo',
    productionUrl: 'https://production.example.com',
    trackingUrl: 'https://tracking.example.com',
    supabaseUrl: 'https://supabase.example.com',
    onMoveToAnotherBoard: (id) => console.log('Move to another board:', id),
    onRemove: (id) => console.log('Remove from board:', id),
  },
}

/**
 * Demonstrates the remove from board feature with confirmation dialog.
 * This story shows the destructive action styling and AlertDialog.
 */
export const WithRemoveAction: Story = {
  args: {
    cardId: toRepoCardId('card-5'),
    repoOwner: 'laststance',
    repoName: 'gitbox',
    onRemove: (id) => console.log('Remove from board:', id),
  },
}

/** A plan marked v1 done: the menu is where it is read and edited. */
const DONE_PLAN: V1Plan = {
  definition: 'Turns one .md file into a PDF with one command.',
  steps: [{ text: 'pnpm test passes in CI', done: true }],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: '2026-12-26T09:00:00+00:00',
  doneAt: '2026-12-28T09:00:00+00:00',
}

/**
 * A card with a comment on screen and a done v1 plan: Hide Comment stands with
 * the board actions, Edit v1 Plan above Clear v1 Plan.
 */
export const WithCommentAndDonePlan: Story = {
  args: {
    cardId: toRepoCardId('card-6'),
    repoOwner: 'laststance',
    repoName: 'md2pdf-cli',
    isCommentShown: true,
    onToggleComment: fn(),
    onMoveToAnotherBoard: fn(),
    onRemove: fn(),
    v1Plan: DONE_PLAN,
    onEditV1Plan: fn(),
    onV1PlanAction: fn(),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'Open menu for laststance/md2pdf-cli',
      }),
    )
    // The menu may still be fading in
    await waitFor(async () =>
      expect(
        screen.getByRole('menuitem', { name: 'Hide Comment' }),
      ).toBeVisible(),
    )
    await expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual([
      'Open on GitHub',
      'Open in Project Cockpit',
      'Move to Another Board',
      'Hide Comment',
      'Edit v1 Plan',
      'Clear v1 Plan',
      'Remove from Board',
    ])
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Edit v1 Plan' }),
    )
    await expect(args.onEditV1Plan).toHaveBeenCalledWith('card-6')
  },
}

/** A card whose comment is hidden: the item shows it again. */
export const WithHiddenComment: Story = {
  args: {
    cardId: toRepoCardId('card-7'),
    repoOwner: 'laststance',
    repoName: 'gitbox',
    isCommentShown: false,
    onToggleComment: fn(),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Open menu for laststance/gitbox' }),
    )
    const item = await screen.findByRole('menuitem', { name: 'Show Comment' })
    await waitFor(async () => expect(item).toBeVisible())
    await userEvent.click(item)
    await expect(args.onToggleComment).toHaveBeenCalledWith('card-7')
  },
}
