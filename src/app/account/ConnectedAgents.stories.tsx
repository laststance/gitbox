/**
 * ConnectedAgents Stories
 *
 * The agents of a user on the account page: listed, none, unreadable, and
 * what Disconnect does when the server agrees and when it does not.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { toast } from 'sonner'
import {
  expect,
  mocked,
  screen,
  userEvent,
  waitFor,
  within,
} from 'storybook/test'

import { ThemedToaster } from '@/components/ThemedToaster'
import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'

import { ConnectedAgents } from './ConnectedAgents'

const meta = {
  title: 'Pages/ConnectedAgents',
  component: ConnectedAgents,
  args: {
    agents: [
      {
        clientId: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987',
        name: 'Claude Code (gitbox)',
        connectedAt: '2026-12-23T11:52:10.779629Z',
      },
      {
        clientId: 'eca98681-910d-4bbd-9963-6ad2060e0ffd',
        name: 'Cursor',
        connectedAt: '2026-12-20T09:00:00Z',
      },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-2xl p-6">
        <Story />
        <ThemedToaster />
      </div>
    ),
  ],
  // Toasts outlive a story
  beforeEach: () => () => toast.dismiss(),
  tags: ['autodocs'],
} satisfies Meta<typeof ConnectedAgents>

export default meta
type Story = StoryObj<typeof meta>

/** Each agent with its day and its own button. */
export const TwoAgents: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getAllByRole('listitem')).toHaveLength(2)
    await expect(
      canvas.getByRole('button', { name: 'Disconnect Claude Code (gitbox)' }),
    ).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Disconnect Cursor' }),
    ).toBeVisible()
  },
}

/** Nobody connected yet: the way to the guide. */
export const NoAgent: Story = {
  args: { agents: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('No agent is connected.')).toBeVisible()
    await expect(
      canvas.getByRole('link', { name: 'How to connect one' }),
    ).toHaveAttribute('href', '/docs/mcp')
  },
}

/** The list could not be read: that is not the same as an empty one. */
export const Unreadable: Story = {
  args: { agents: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText(/Could not load your agents/)).toBeVisible()
    await expect(canvas.queryByText('No agent is connected.')).toBeNull()
  },
}

/** The agent leaves the list, and the keyboard stays in the section. */
export const DisconnectsOneAgent: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: true,
      data: null,
    })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Disconnect Cursor' }),
    )

    await waitFor(async () =>
      expect(canvas.queryByText('Cursor')).not.toBeInTheDocument(),
    )
    await expect(canvas.getByText('Claude Code (gitbox)')).toBeVisible()
    await expect(
      canvas.getByRole('heading', { name: 'Connected Agents' }),
    ).toHaveFocus()
  },
}

/** Still connected, as far as anybody knows: the agent stays in the list. */
export const DisconnectFails: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: false,
      error: 'Could not reach the sign-in service. Try again.',
    })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: 'Disconnect Cursor' })

    await userEvent.click(button)

    // A toast fades in
    await waitFor(async () =>
      expect(
        screen.getByText('Could not reach the sign-in service. Try again.'),
      ).toBeVisible(),
    )
    await expect(button).toBeEnabled()
  },
}
