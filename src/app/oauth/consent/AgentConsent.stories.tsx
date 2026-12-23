/**
 * AgentConsent Stories
 *
 * The question of an agent in its states: open, with a name nobody would
 * choose in good faith, refused by the server, and answered. The Server
 * Actions run as written up to their guard, which each story answers.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, mocked, userEvent, waitFor, within } from 'storybook/test'

import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'
import { toAgentName } from '@/lib/utils/to-agent-name'

import { AgentConsent } from './AgentConsent'

const meta = {
  title: 'Pages/AgentConsent',
  component: AgentConsent,
  args: {
    authorizationId: 'raudkjnpq6hkz2i65rfb7rlbgj3jhjbx',
    agentName: 'Claude Code (gitbox)',
    returnPlace: 'this computer (localhost:3118)',
    accountName: 'octocat',
  },
  decorators: [
    (Story) => (
      <div className="bg-card text-muted-foreground w-full max-w-md space-y-6 p-6">
        <Story />
      </div>
    ),
  ],
  tags: ['autodocs'],
} satisfies Meta<typeof AgentConsent>

export default meta
type Story = StoryObj<typeof meta>

/** Who asks, for which account, where the answer goes, and two answers. */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('Claude Code (gitbox)')).toBeVisible()
    await expect(canvas.getByText('octocat')).toBeVisible()
    await expect(canvas.getByText(/GitBox has not checked it/)).toBeVisible()
    await expect(
      canvas.getByText('this computer (localhost:3118)'),
    ).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Allow' })).toBeEnabled()
    await expect(canvas.getByRole('button', { name: 'Deny' })).toBeEnabled()
  },
}

/**
 * The longest name that is shown, without a place to break, on a phone: the
 * words around it and both buttons stay inside the card.
 */
export const LongestNameOnAPhone: Story = {
  args: {
    agentName: toAgentName('W'.repeat(1_024)),
    returnPlace: `${'a'.repeat(60)}.${'b'.repeat(60)}.example`,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }} data-testid="phone">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const phone = canvas.getByTestId('phone')

    await expect(phone.scrollWidth).toBe(phone.clientWidth)
    const allow = canvas.getByRole('button', { name: 'Allow' })
    await expect(allow.getBoundingClientRect().right).toBeLessThanOrEqual(
      phone.getBoundingClientRect().right,
    )
  },
}

/** The request was used or has expired: the reason, and buttons that work. */
export const RefusedByTheServer: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: false,
      error: 'This request is no longer valid. Start again from your agent.',
    })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Allow' }))

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This request is no longer valid. Start again from your agent.',
    )
    await waitFor(async () =>
      expect(canvas.getByRole('button', { name: 'Deny' })).toBeEnabled(),
    )
  },
}

/** The request failed on the way: nothing is claimed about the answer. */
export const NoAnswerFromTheServer: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockRejectedValue(
      new TypeError('Failed to fetch'),
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Deny' }))

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Could not reach the sign-in service. Try again.',
    )
  },
}

/**
 * After Allow the browser opens the agent's address. An address inside the
 * page keeps the story on screen, as cursor:// does.
 */
export const Allowed: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: true,
      data: { returnAddress: '#back-at-the-agent' },
    })
    return (): void => {
      window.location.hash = ''
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Allow' }))

    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'Connected. Go back to your agent.',
    )
    await expect(window.location.hash).toBe('#back-at-the-agent')
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}

/** Until the server answers, neither button can be pressed again. */
export const WaitingForTheServer: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockReturnValue(new Promise(() => {}))
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Allow' }))

    await expect(canvas.getByRole('button', { name: 'Allow' })).toBeDisabled()
    await expect(canvas.getByRole('button', { name: 'Deny' })).toBeDisabled()
    await expect(withAuthResultRateLimit).toHaveBeenCalledTimes(1)
  },
}

/** After Deny the agent hears it too, and the page says so. */
export const Denied: Story = {
  beforeEach: () => {
    mocked(withAuthResultRateLimit).mockResolvedValue({
      success: true,
      data: { returnAddress: '#refused-at-the-agent' },
    })
    return (): void => {
      window.location.hash = ''
    }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Deny' }))

    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'Not connected. You can close this page.',
    )
    await expect(window.location.hash).toBe('#refused-at-the-agent')
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
