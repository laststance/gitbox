/**
 * Tabs Component Stories
 *
 * One panel at a time, chosen by a row of tabs. The story presses the keys:
 * a browser moves the focus, happy-dom does not lay out a wrapped row.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs'

const meta = {
  title: 'UI/Tabs',
  component: Tabs,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  render: () => (
    <Tabs defaultValue="general" className="w-[260px]">
      <TabsList aria-label="Settings">
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="cards">Cards</TabsTrigger>
        <TabsTrigger value="danger">Danger Zone</TabsTrigger>
      </TabsList>
      <TabsContent value="general" className="py-4">
        The name of the board
      </TabsContent>
      <TabsContent value="cards" className="py-4">
        What a card shows
      </TabsContent>
      <TabsContent value="danger" className="py-4">
        Delete the board
      </TabsContent>
    </Tabs>
  ),
} satisfies Meta<typeof Tabs>

export default meta
type Story = StoryObj<typeof meta>

/** Three tabs in a narrow place: the last one stands in a second row. */
export const Default: Story = {}

/** Left, Right, Home and End go through the tabs, over both rows. */
export const ArrowKeysChooseATab: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    // Tab reaches the row once, on the chosen tab
    await userEvent.tab()
    await expect(canvas.getByRole('tab', { name: 'General' })).toHaveFocus()

    await userEvent.keyboard('{ArrowRight}')
    await waitFor(async () =>
      expect(canvas.getByRole('tab', { name: 'Cards' })).toHaveFocus(),
    )
    await expect(canvas.getByText('What a card shows')).toBeVisible()

    await userEvent.keyboard('{End}')
    await waitFor(async () =>
      expect(canvas.getByRole('tab', { name: 'Danger Zone' })).toHaveFocus(),
    )
    await expect(canvas.getByText('Delete the board')).toBeVisible()

    // From the last one on to the first
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(async () =>
      expect(canvas.getByRole('tab', { name: 'General' })).toHaveFocus(),
    )
    await expect(canvas.getByText('The name of the board')).toBeVisible()
  },
}
