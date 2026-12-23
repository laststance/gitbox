/**
 * Unit Tests: ConnectedAgents
 *
 * What the list on the account page shows after a Disconnect, when the page
 * gets fresh data. The states themselves are in ConnectedAgents.stories.tsx.
 *
 * @see src/app/account/ConnectedAgents.tsx
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'

import { ConnectedAgents } from '@/app/account/ConnectedAgents'
import { disconnectAgent } from '@/lib/actions/agent-connections'

vi.mock('@/lib/actions/agent-connections', () => ({
  disconnectAgent: vi.fn(),
}))

describe('ConnectedAgents', () => {
  // Value: protects=the user can disconnect an agent they allowed again;
  //   fails_when=an agent stays hidden for its id alone; why_new=the page
  //   keeps its state when the server sends it again; seam=none; no_claim=none
  //   beyond protects
  test('shows an agent again that was allowed again after a Disconnect', async () => {
    // Arrange
    vi.mocked(disconnectAgent).mockResolvedValue({ success: true, data: null })
    const { rerender } = render(
      <ConnectedAgents
        agents={[
          {
            clientId: 'client-1',
            name: 'Cursor',
            connectedAt: '2026-12-20T09:00:00Z',
          },
        ]}
      />,
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Disconnect Cursor' }),
    )
    await waitFor(() =>
      expect(screen.getByText('No agent is connected.')).toBeVisible(),
    )

    // Act: the server sends the page again
    rerender(
      <ConnectedAgents
        agents={[
          {
            clientId: 'client-1',
            name: 'Cursor',
            connectedAt: '2026-12-23T11:52:10Z',
          },
        ]}
      />,
    )

    // Assert
    expect(
      screen.getByRole('button', { name: 'Disconnect Cursor' }),
    ).toBeVisible()
  })
})
