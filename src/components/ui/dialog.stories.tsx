/**
 * Dialog Component Stories
 *
 * A modal dialog component built on Radix UI Dialog primitive.
 * Provides accessible modal dialogs with overlay, proper focus management,
 * and keyboard navigation. Includes subcomponents: DialogTrigger, DialogContent,
 * DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { toast } from 'sonner'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'

import { ThemedToaster } from '@/components/ThemedToaster'

import { Button } from './button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog'

const meta = {
  title: 'UI/Dialog',
  component: Dialog,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Dialog>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dialog Title</DialogTitle>
          <DialogDescription>
            This is a dialog description. It provides context about the dialog
            content.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <p>Dialog content goes here</p>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
}

export const Simple: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Open Simple Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Simple Dialog</DialogTitle>
          <DialogDescription>
            A simple dialog without footer actions
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <p>This dialog only has a close button in the header.</p>
        </div>
      </DialogContent>
    </Dialog>
  ),
}

export const WithForm: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open Form Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create New Item</DialogTitle>
          <DialogDescription>
            Fill in the form below to create a new item
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <label htmlFor="dialog-name" className="text-sm font-medium">
              Name
            </label>
            <input
              id="dialog-name"
              type="text"
              className="mt-1 w-full rounded-md border px-3 py-2"
              placeholder="Enter name"
            />
          </div>
          <div>
            <label htmlFor="dialog-description" className="text-sm font-medium">
              Description
            </label>
            <textarea
              id="dialog-description"
              className="mt-1 w-full rounded-md border px-3 py-2"
              placeholder="Enter description"
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
}

const undo = fn()

/**
 * A toast above an open dialog: Alt+T leads to it, its button works, and the
 * focus comes back into the dialog, which stays open. Dialog and toaster are
 * drawn at once here, as on a page that opens with a dialog.
 */
export const ToastAboveTheDialog: Story = {
  render: () => (
    <>
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename</DialogTitle>
            <DialogDescription>The name of the board</DialogDescription>
          </DialogHeader>
          <Button
            onClick={() =>
              toast('Saved', { action: { label: 'Undo', onClick: undo } })
            }
          >
            Save
          </Button>
        </DialogContent>
      </Dialog>
      <ThemedToaster />
    </>
  ),
  play: async () => {
    // Arrange
    const save = await screen.findByRole('button', { name: 'Save' })
    await userEvent.click(save)
    const undoButton = await screen.findByRole('button', { name: 'Undo' })

    // Act: the list of toasts, the toast, its button
    await userEvent.keyboard('{Alt>}t{/Alt}')
    await expect(document.querySelector('[data-sonner-toaster]')).toHaveFocus()
    await userEvent.tab()
    await userEvent.tab()
    await expect(undoButton).toHaveFocus()
    await userEvent.keyboard('{Enter}')

    // Assert
    await expect(undo).toHaveBeenCalledTimes(1)
    await waitFor(async () => expect(undoButton).not.toBeInTheDocument())
    await waitFor(async () => expect(save).toHaveFocus())
    await expect(screen.getByRole('dialog')).toBeVisible()
  },
}
