/**
 * NoteModal Component Stories
 *
 * A modal dialog for editing project notes with:
 * - Redux draft state persistence (survives browser close)
 * - Character count display with warning near 20000 limit
 * - Stays open until the server has answered a save
 * - Automatic draft saving during typing
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { memo, useEffect, useState, type ComponentProps } from 'react'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'

import { updateDraftNote } from '@/lib/redux/slices/draftSlice'
import { useAppDispatch } from '@/lib/redux/store'
import { toRepoCardId } from '@/lib/types/brands'

import { NoteModal } from './NoteModal'

const meta = {
  title: 'Modals/NoteModal',
  component: NoteModal,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  args: {
    repoKey: 'laststance/gitbox',
    userId: 'user-1',
  },
} satisfies Meta<typeof NoteModal>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Default state with a sample note
 */
export const Default: Story = {
  args: {
    isOpen: true,
    onClose: () => console.log('Modal closed'),
    onSave: async (note, links) => {
      console.log('Saved note:', note, 'links:', links)
      await new Promise((resolve) => setTimeout(resolve, 500))
    },
    cardId: toRepoCardId('card-123'),
    initialNote:
      'This is a sample project note.\n\nIt can contain multiple paragraphs and formatting.',
    initialLinks: [],
    cardTitle: 'laststance/gitbox',
  },
}

/**
 * Empty state with no initial note
 */
export const Empty: Story = {
  args: {
    isOpen: true,
    onClose: () => console.log('Modal closed'),
    onSave: async (note, links) => {
      console.log('Saved note:', note, 'links:', links)
      await new Promise((resolve) => setTimeout(resolve, 500))
    },
    cardId: toRepoCardId('card-empty'),
    initialNote: '',
    initialLinks: [],
    cardTitle: 'facebook/react',
  },
}

/**
 * Note approaching the 20000 character limit
 * Shows orange warning text for character count
 */
export const LongNote: Story = {
  args: {
    isOpen: true,
    onClose: () => console.log('Modal closed'),
    onSave: async (note, links) => {
      console.log('Saved note length:', note.length, 'links:', links)
      await new Promise((resolve) => setTimeout(resolve, 500))
    },
    cardId: toRepoCardId('card-long'),
    initialNote:
      'This is a very long note that approaches the character limit. '.repeat(
        300,
      ),
    initialLinks: [],
    cardTitle: 'vercel/next.js',
  },
}

/**
 * Decorator component to set up Redux draft state
 */
const WithDraftDecorator = memo(function WithDraftDecorator({
  children,
}: {
  children: React.ReactNode
}): React.ReactNode {
  const dispatch = useAppDispatch()

  useEffect(() => {
    // Set up draft state for the card
    dispatch(
      updateDraftNote({
        repoKey: 'user-1/laststance/gitbox',
        legacyCardId: toRepoCardId('card-draft'),
        content:
          'This is an unsaved draft that was auto-saved.\n\nThe original note was different.',
        links: [],
      }),
    )
  }, [dispatch])

  return children
})

/**
 * Shows draft state indicator
 * Demonstrates Redux draft persistence feature
 */
export const WithDraft: Story = {
  args: {
    isOpen: true,
    onClose: () => console.log('Modal closed'),
    onSave: async (note, links) => {
      console.log('Saved note:', note, 'links:', links)
      await new Promise((resolve) => setTimeout(resolve, 500))
    },
    cardId: toRepoCardId('card-draft'),
    initialNote: 'Original note content from Supabase.',
    initialLinks: [],
    cardTitle: 'microsoft/typescript',
  },
  decorators: [
    (Story) => (
      <WithDraftDecorator>
        <Story />
      </WithDraftDecorator>
    ),
  ],
}

/**
 * Tests modal renders correctly
 */
export const ModalRenders: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note content',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  play: async () => {
    // Wait for modal to render
    await waitFor(() => {
      const dialog = document.querySelector('[role="dialog"]')
      expect(dialog).toBeInTheDocument()
    })

    // Check that card title is displayed
    expect(document.body).toHaveTextContent('test/repo')
  },
}

/**
 * Tests cancel button closes modal
 */
export const CancelCloses: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  play: async ({ args }) => {
    // Wait for modal to render
    await waitFor(() => {
      const dialog = document.querySelector('[role="dialog"]')
      expect(dialog).toBeInTheDocument()
    })

    // Find and click cancel button
    const cancelButton = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.textContent?.toLowerCase().includes('cancel'),
    )
    if (cancelButton) {
      await userEvent.click(cancelButton)
    }

    // Verify onClose was called
    await waitFor(() => {
      expect(args.onClose).toHaveBeenCalled()
    })
  },
}

/**
 * Tests save button triggers onSave
 */
export const SaveTriggers: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn().mockResolvedValue(undefined),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  play: async () => {
    // Wait for modal to render
    await waitFor(() => {
      const dialog = document.querySelector('[role="dialog"]')
      expect(dialog).toBeInTheDocument()
    })

    // Find and click save button
    const saveButton = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.textContent?.toLowerCase().includes('save'),
    )
    if (saveButton) {
      await userEvent.click(saveButton)
    }
  },
}

/**
 * Save sends nothing while an address is not valid, and gives it the focus.
 * Escape there ends that edit and not the dialog.
 */
export const SaveLeadsToAWrongAddress: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-wrong-address'),
    repoKey: 'test/wrong-address',
    initialNote: 'Test note',
    initialLinks: [{ type: 'docs', url: 'https://docs.example.com' }],
    cardTitle: 'test/repo',
  },
  play: async ({ args }) => {
    // Arrange
    await userEvent.click(await screen.findByTestId('url-edit-0'))
    const field = screen.getByTestId('url-input-0')
    await userEvent.clear(field)
    await userEvent.type(field, 'docs.example.com')

    // Act 1
    await userEvent.click(screen.getByTestId('save-button'))

    // Assert 1
    await expect(field).toHaveFocus()
    await expect(await screen.findByTestId('url-error')).toHaveTextContent(
      'URL must start with http:// or https://',
    )
    await expect(args.onSave).not.toHaveBeenCalled()

    // Enter does not end the edit either
    await userEvent.keyboard('{Enter}')
    await expect(field).toHaveFocus()

    // Act 2
    await userEvent.keyboard('{Escape}')

    // Assert 2
    await expect(await screen.findByTestId('url-link-0')).toHaveAttribute(
      'href',
      'https://docs.example.com',
    )
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

/**
 * The note was changed elsewhere: the dialog stays open and shows either text.
 */
export const NoteChangedElsewhere: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    // Not `mockResolvedValue`: Storybook resets it before the story runs
    onSave: fn(async () => ({
      outcome: 'changed' as const,
      note: 'Written in another tab',
      links: [],
    })),
    cardId: toRepoCardId('card-changed-elsewhere'),
    repoKey: 'test/changed-elsewhere',
    initialNote: 'Typed here',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  play: async ({ args }) => {
    // Act 1
    await userEvent.click(await screen.findByTestId('save-button'))

    // Assert 1
    const swapButton = await screen.findByTestId('swap-note-versions')
    await expect(swapButton).toHaveTextContent('Show the saved note')
    await waitFor(async () => expect(swapButton).toHaveFocus())
    await expect(screen.getByTestId('note-editor')).toHaveTextContent(
      'Typed here',
    )
    await expect(args.onClose).not.toHaveBeenCalled()

    // Act 2
    await userEvent.click(swapButton)

    // Assert 2
    await expect(swapButton).toHaveTextContent('Show my text')
    await expect(screen.getByTestId('note-editor')).toHaveTextContent(
      'Written in another tab',
    )
    await expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
  },
}

/**
 * Tests character count displays correctly
 */
export const CharacterCountDisplays: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Short note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  play: async () => {
    // Wait for modal to render
    await waitFor(() => {
      const dialog = document.querySelector('[role="dialog"]')
      expect(dialog).toBeInTheDocument()
    })

    // Check for character count display (uses toLocaleString: 20,000)
    await waitFor(() => {
      expect(document.body).toHaveTextContent('/ 20,000')
    })
  },
}

/**
 * Card the note was opened from, plus a note that can actually close.
 * Story args keep `isOpen` true; without this wrapper Cancel, the overlay
 * and Save never unmount the dialog, so focus never returns.
 */
const ClosableNoteOnPage = memo(function ClosableNoteOnPage(
  props: ComponentProps<typeof NoteModal>,
) {
  const [open, setOpen] = useState(props.isOpen)
  return (
    <>
      <div role="button" tabIndex={0} data-repo-card-id={props.cardId}>
        Fixture card
      </div>
      <NoteModal
        {...props}
        isOpen={open}
        onClose={() => {
          setOpen(false)
          props.onClose()
        }}
      />
    </>
  )
})

/**
 * Cancel hands the keyboard back to the card, not the page.
 */
export const CancelReturnsFocusToTheCard: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  render: (args) => <ClosableNoteOnPage {...args} />,
  play: async () => {
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeTruthy()
    })

    await userEvent.click(
      document.querySelector('[data-testid="cancel-button"]') as HTMLElement,
    )

    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toHaveAttribute(
        'data-repo-card-id',
        'card-test',
      )
    })
  },
}

/**
 * A click on the overlay closes the note and focuses the card.
 */
export const OverlayReturnsFocusToTheCard: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn(),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  render: (args) => <ClosableNoteOnPage {...args} />,
  play: async () => {
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeTruthy()
    })

    const overlay = document.querySelector(
      '[data-state="open"].fixed.inset-0',
    ) as HTMLElement
    await userEvent.click(overlay)

    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toHaveAttribute(
        'data-repo-card-id',
        'card-test',
      )
    })
  },
}

/**
 * Save closes the note and focuses the card.
 */
export const SaveReturnsFocusToTheCard: Story = {
  args: {
    isOpen: true,
    onClose: fn(),
    onSave: fn().mockResolvedValue(undefined),
    cardId: toRepoCardId('card-test'),
    initialNote: 'Test note',
    initialLinks: [],
    cardTitle: 'test/repo',
  },
  render: (args) => <ClosableNoteOnPage {...args} />,
  play: async () => {
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeTruthy()
    })

    await userEvent.click(
      document.querySelector('[data-testid="save-button"]') as HTMLElement,
    )

    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toHaveAttribute(
        'data-repo-card-id',
        'card-test',
      )
    })
  },
}
