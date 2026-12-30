/**
 * HeldRepositoryList Component Stories
 *
 * The "Already placed elsewhere" list shown at the bottom of the Add
 * Repositories picker. A repository may sit on only one board (Issue #215)
 * unless the user allows several (Issue #461), so repositories the user cannot add are listed with a link to where they live.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'

import { toBoardId } from '@/lib/types/brands'

import { HeldRepositoryList } from './HeldRepositoryList'

const meta = {
  title: 'Board/AddRepositoryCombobox/HeldRepositoryList',
  component: HeldRepositoryList,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  decorators: [
    // Same inner width as the picker panel (w-120 minus p-4)
    (Story) => (
      <div className="w-112">
        <Story />
      </div>
    ),
  ],
  args: {
    boardId: toBoardId('00000000-0000-0000-0000-000000000101'),
    defaultStatusId: null,
    onMoved: (): void => {},
    repositories: [],
  },
} satisfies Meta<typeof HeldRepositoryList>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Two repositories, each on a different board.
 */
export const OnAnotherBoard: Story = {
  args: {
    repositories: [
      {
        id: 1,
        fullName: 'laststance/gitbox',
        boardId: '00000000-0000-0000-0000-000000000101',
        boardName: 'Work Projects',
        cardId: '00000000-0000-4000-8000-000000000001',
      },
      {
        id: 2,
        fullName: 'laststance/old-project',
        boardId: '00000000-0000-0000-0000-000000000102',
        boardName: 'Side Projects',
        cardId: '00000000-0000-4000-8000-000000000002',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('Already placed elsewhere (2)')).toBeVisible()
    await expect(
      canvas.getByRole('link', {
        name: 'On Work Projects, which holds laststance/gitbox',
      }),
    ).toHaveAttribute(
      'href',
      '/board/00000000-0000-0000-0000-000000000101?card=00000000-0000-4000-8000-000000000001',
    )
    await expect(
      canvas.getByRole('link', {
        name: 'On Side Projects, which holds laststance/old-project',
      }),
    ).toHaveAttribute(
      'href',
      '/board/00000000-0000-0000-0000-000000000102?card=00000000-0000-4000-8000-000000000002',
    )
  },
}

/**
 * Long repository and board names truncate instead of widening the panel.
 */
export const LongNames: Story = {
  args: {
    repositories: [
      {
        id: 3,
        fullName:
          'a-very-long-organization-name/a-very-long-repository-name-that-does-not-fit-the-panel',
        boardId: '00000000-0000-0000-0000-000000000101',
        boardName: 'A board with a remarkably long name that also does not fit',
        cardId: '00000000-0000-4000-8000-000000000003',
      },
    ],
  },
}

/**
 * More rows than fit: the list scrolls on its own.
 */
export const ManyRows: Story = {
  args: {
    repositories: Array.from({ length: 8 }, (_, index) => ({
      id: 100 + index,
      fullName: `laststance/project-${index + 1}`,
      boardId: '00000000-0000-0000-0000-000000000101',
      boardName: 'Work Projects',
      cardId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    })),
  },
}
